from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.auth.security import hash_password_async, verify_password_async
from gapfinder.db import (
    Document,
    DocumentChunk,
    PastPaperQuestion,
    QuestionTopicMapping,
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    RevisionPlan,
    RevisionPlanItem,
    Subject,
    Topic,
    TopicMasterySnapshot,
    User,
    dispose_engine,
    generate_uuid,
    utc_now,
    write_session,
)

DEMO_EMAIL = "student@demo.com"
DEMO_PASSWORD = "demo123"
DEMO_FULL_NAME = "Demo Student"
DEMO_SUBJECT_TITLE = "Thermodynamics & Heat Transfer"


@dataclass(frozen=True, slots=True)
class SeedDemoResult:
    user: User
    subject_id: str
    created: bool
    reset_performed: bool


def _sha256_text(text_value: str) -> str:
    return hashlib.sha256(text_value.encode("utf-8")).hexdigest()


async def _ensure_demo_user(session: AsyncSession, *, reset: bool) -> User:
    demo_user = (
        await session.execute(select(User).where(User.email == DEMO_EMAIL))
    ).scalar_one_or_none()

    if demo_user is None:
        password_hash = await hash_password_async(DEMO_PASSWORD)
        demo_user = User(
            id=generate_uuid(),
            email=DEMO_EMAIL,
            password_hash=password_hash,
            full_name=DEMO_FULL_NAME,
            is_demo=True,
        )
        session.add(demo_user)
        await session.flush()
        return demo_user

    if not demo_user.is_demo:
        demo_user.is_demo = True
    if reset:
        demo_user.full_name = DEMO_FULL_NAME
        if not await verify_password_async(DEMO_PASSWORD, demo_user.password_hash):
            demo_user.password_hash = await hash_password_async(DEMO_PASSWORD)
    await session.flush()
    return demo_user


async def seed_demo_workspace(
    session: AsyncSession,
    reset: bool = False,
) -> SeedDemoResult:
    """Create or reset the isolated demo account and its rich sample subject workspace.

    This helper flushes all ORM entities onto `session` without committing so callers
    can wrap it inside `begin_immediate(db)` or `write_session()`.
    """
    demo_user = await _ensure_demo_user(session, reset=reset)

    existing_subjects = (
        (
            await session.execute(
                select(Subject)
                .where(Subject.user_id == demo_user.id)
                .order_by(Subject.created_at.asc())
            )
        )
        .scalars()
        .all()
    )

    if existing_subjects and not reset:
        preferred = next(
            (s for s in existing_subjects if s.title == DEMO_SUBJECT_TITLE),
            existing_subjects[0],
        )
        return SeedDemoResult(
            user=demo_user,
            subject_id=preferred.id,
            created=False,
            reset_performed=False,
        )

    if existing_subjects and reset:
        for subj in existing_subjects:
            await session.delete(subj)
        await session.flush()

    now = utc_now()
    today = date.today()

    subject = Subject(
        id=generate_uuid(),
        user_id=demo_user.id,
        title=DEMO_SUBJECT_TITLE,
        description=(
            "Core engineering thermodynamics covering the First and Second Laws, entropy, "
            "power cycles, ideal gas processes, and conduction/convection/radiation heat transfer."
        ),
        exam_date=today + timedelta(days=21),
        daily_study_minutes=90,
        status="ACTIVE",
        topic_source="syllabus",
    )
    session.add(subject)
    await session.flush()

    # 1. Sample Documents (syllabus, notes, past_paper)
    doc_syllabus_id = generate_uuid()
    doc_notes_id = generate_uuid()
    doc_paper_id = generate_uuid()

    doc_syllabus = Document(
        id=doc_syllabus_id,
        subject_id=subject.id,
        doc_type="syllabus",
        filename="ME301_Thermodynamics_Syllabus.pdf",
        storage_path=f"/data/uploads/{subject.id}/{doc_syllabus_id}.pdf",
        sha256_hash=_sha256_text(f"demo-syllabus-{subject.id}"),
        page_count=3,
        ingestion_status="COMPLETED",
        chroma_sync_status="SYNCED",
    )
    doc_notes = Document(
        id=doc_notes_id,
        subject_id=subject.id,
        doc_type="notes",
        filename="Thermodynamics_Lecture_Notes_Ch1_Ch6.pdf",
        storage_path=f"/data/uploads/{subject.id}/{doc_notes_id}.pdf",
        sha256_hash=_sha256_text(f"demo-notes-{subject.id}"),
        page_count=24,
        ingestion_status="COMPLETED",
        chroma_sync_status="SYNCED",
    )
    doc_paper = Document(
        id=doc_paper_id,
        subject_id=subject.id,
        doc_type="past_paper",
        filename="ME301_Final_Exam_2025.pdf",
        storage_path=f"/data/uploads/{subject.id}/{doc_paper_id}.pdf",
        sha256_hash=_sha256_text(f"demo-past-paper-{subject.id}"),
        page_count=6,
        ingestion_status="COMPLETED",
        chroma_sync_status="SYNCED",
    )
    session.add_all([doc_syllabus, doc_notes, doc_paper])
    await session.flush()

    # 2. Hierarchical Topic Tree (depth 0 units + depth 1 scorable leaves summing to 1.0)
    unit_laws = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=None,
        depth=0,
        order_index=0,
        title="Laws of Thermodynamics",
        description="Energy conservation, closed and open systems, entropy, and irreversibility.",
        is_scorable=False,
        exam_weightage=0.0,
        weightage_source="past_paper",
        matched_question_count=0,
    )
    unit_cycles = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=None,
        depth=0,
        order_index=1,
        title="Thermodynamic Cycles & Ideal Gases",
        description="Heat engines, Carnot efficiency, Rankine cycle, and ideal gas processes.",
        is_scorable=False,
        exam_weightage=0.0,
        weightage_source="past_paper",
        matched_question_count=0,
    )
    unit_heat = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=None,
        depth=0,
        order_index=2,
        title="Heat Transfer Mechanisms",
        description="Steady conduction, convective boundary layers, and thermal radiation.",
        is_scorable=False,
        exam_weightage=0.0,
        weightage_source="past_paper",
        matched_question_count=0,
    )
    session.add_all([unit_laws, unit_cycles, unit_heat])
    await session.flush()

    topic_first_law = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_laws.id,
        depth=1,
        order_index=0,
        title="First Law & Energy Conservation",
        description="Closed-system energy balance dU = Q - W and steady-flow enthalpy equations.",
        is_scorable=True,
        exam_weightage=0.20,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    topic_second_law = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_laws.id,
        depth=1,
        order_index=1,
        title="Second Law & Entropy",
        description="Clausius inequality, entropy generation S_gen >= 0, and reversible limits.",
        is_scorable=True,
        exam_weightage=0.20,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    topic_cycles = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_cycles.id,
        depth=1,
        order_index=0,
        title="Carnot & Rankine Cycles",
        description="Carnot thermal efficiency, Rankine cycle T-s diagram, and pump/turbine work.",
        is_scorable=True,
        exam_weightage=0.20,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    topic_ideal_gas = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_cycles.id,
        depth=1,
        order_index=1,
        title="Ideal Gas Processes",
        description="Isothermal, adiabatic, isobaric, and polytropic work and heat relations.",
        is_scorable=True,
        exam_weightage=0.15,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    topic_conduction = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_heat.id,
        depth=1,
        order_index=0,
        title="Conduction & Fourier's Law",
        description="1D steady conduction, thermal resistance networks, and composite walls.",
        is_scorable=True,
        exam_weightage=0.15,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    topic_convection_rad = Topic(
        id=generate_uuid(),
        subject_id=subject.id,
        parent_topic_id=unit_heat.id,
        depth=1,
        order_index=1,
        title="Convection & Radiation",
        description="Newton's law of cooling and Stefan-Boltzmann radiative heat exchange.",
        is_scorable=True,
        exam_weightage=0.10,
        weightage_source="past_paper",
        matched_question_count=1,
    )
    leaf_topics = [
        topic_first_law,
        topic_second_law,
        topic_cycles,
        topic_ideal_gas,
        topic_conduction,
        topic_convection_rad,
    ]
    session.add_all(leaf_topics)
    await session.flush()

    # 3. Document Chunks across syllabus, notes, and past paper
    syllabus_chunk_text = (
        "ME301 Syllabus: Unit 1 Laws of Thermodynamics (First Law, Second Law & Entropy); "
        "Unit 2 Thermodynamic Cycles & Ideal Gases (Carnot, Rankine, Ideal Gas Processes); "
        "Unit 3 Heat Transfer Mechanisms (Fourier Conduction, Convection & Radiation)."
    )
    syllabus_chunk = DocumentChunk(
        id=generate_uuid(),
        document_id=doc_syllabus.id,
        subject_id=subject.id,
        topic_id=None,
        chunk_index=0,
        page_number=1,
        section_heading="Course Outline",
        text_content=syllabus_chunk_text,
        token_count=len(syllabus_chunk_text.split()),
        content_hash=_sha256_text(syllabus_chunk_text),
    )

    notes_specs: list[tuple[Topic, int, str, str]] = [
        (
            topic_first_law,
            3,
            "1.2 First Law for Closed and Steady-Flow Systems",
            (
                "For a closed system undergoing a process, the First Law of Thermodynamics states "
                "that delta U = Q - W, where Q is heat added to the system and W is work done by "
                "the system. For steady-flow devices such as turbines and nozzles, enthalpy "
                "h = u + Pv accounts for flow work."
            ),
        ),
        (
            topic_second_law,
            7,
            "2.3 Entropy Balance and Clausius Inequality",
            (
                "By the Clausius inequality, cyclic integral(delta Q / T) <= 0. For any process, "
                "dS = delta Q / T_b + delta S_gen, where entropy generation S_gen >= 0. "
                "An adiabatic process is isentropic (delta S = 0) only when it is also "
                "internally reversible."
            ),
        ),
        (
            topic_cycles,
            11,
            "3.1 Carnot Efficiency and Ideal Rankine Cycle",
            (
                "A reversible Carnot engine operating between absolute temperatures T_H and T_C "
                "achieves maximum thermal efficiency eta_max = 1 - T_C / T_H (with T in Kelvin). "
                "In an ideal Rankine cycle, saturated or superheated steam expands isentropically "
                "through the turbine before condensing at constant pressure."
            ),
        ),
        (
            topic_ideal_gas,
            15,
            "4.2 Reversible Polytropic and Adiabatic Gas Processes",
            (
                "For an ideal gas undergoing a reversible adiabatic (isentropic) process with "
                "constant specific heats, P * V^gamma = constant, where gamma = c_p / c_v. "
                "In an isothermal expansion at constant temperature T, internal energy change "
                "delta U = 0 and boundary work equals nRT * ln(V2 / V1)."
            ),
        ),
        (
            topic_conduction,
            19,
            "5.1 Fourier's Law and Thermal Resistance Networks",
            (
                "Fourier's law of heat conduction gives q_x = -k * A * (dT / dx). For a plane wall "
                "of thickness L, conductivity k, and area A, conductive thermal resistance is "
                "R_cond = L / (k * A). Series layers add resistances directly: R_total = R1 + R2."
            ),
        ),
        (
            topic_convection_rad,
            22,
            "6.1 Newton's Law of Cooling and Thermal Radiation",
            (
                "Convective heat transfer follows Newton's law of cooling: "
                "Q_dot = h * A * (T_s - T_inf). Thermal radiation emitted by a surface with "
                "emissivity epsilon is given by the Stefan-Boltzmann law: "
                "E = epsilon * sigma * A * T_s^4, where T_s is in Kelvin."
            ),
        ),
    ]

    note_chunks_by_topic_id: dict[str, DocumentChunk] = {}
    note_chunks: list[DocumentChunk] = []
    for idx, (topic, page_num, heading, content) in enumerate(notes_specs):
        chunk = DocumentChunk(
            id=generate_uuid(),
            document_id=doc_notes.id,
            subject_id=subject.id,
            topic_id=topic.id,
            chunk_index=idx,
            page_number=page_num,
            section_heading=heading,
            text_content=content,
            token_count=len(content.split()),
            content_hash=_sha256_text(content),
        )
        note_chunks.append(chunk)
        note_chunks_by_topic_id[topic.id] = chunk

    paper_chunk_text = (
        "ME301 Final Exam 2025: Q1 Closed-system First Law energy balance (10 marks); "
        "Q2 Adiabatic irreversible entropy generation (10 marks); "
        "Q3 Carnot & Rankine cycle efficiency calculation (10 marks); "
        "Q4 Isentropic ideal gas expansion (8 marks); "
        "Q5 Composite plane wall thermal resistance (8 marks); "
        "Q6 Combined convection and Stefan-Boltzmann radiation (6 marks)."
    )
    paper_chunk = DocumentChunk(
        id=generate_uuid(),
        document_id=doc_paper.id,
        subject_id=subject.id,
        topic_id=None,
        chunk_index=0,
        page_number=1,
        section_heading="Examination Questions",
        text_content=paper_chunk_text,
        token_count=len(paper_chunk_text.split()),
        content_hash=_sha256_text(paper_chunk_text),
    )

    session.add_all([syllabus_chunk, *note_chunks, paper_chunk])
    await session.flush()

    # 4. PastPaperQuestions & QuestionTopicMappings
    pp_specs: list[tuple[Topic, str, float, int, float]] = [
        (
            topic_first_law,
            (
                "A rigid tank receives 120 kJ of heat while a paddle wheel performs 30 kJ of "
                "work on the gas. Determine the change in internal energy."
            ),
            10.0,
            1,
            0.91,
        ),
        (
            topic_second_law,
            (
                "Explain why an adiabatic process is not necessarily isentropic and state the "
                "sign of entropy generation for an irreversible process."
            ),
            10.0,
            2,
            0.89,
        ),
        (
            topic_cycles,
            (
                "Calculate the maximum theoretical efficiency of a heat engine operating between "
                "900 K and 300 K and sketch the ideal Rankine cycle on a T-s diagram."
            ),
            10.0,
            3,
            0.92,
        ),
        (
            topic_ideal_gas,
            (
                "An ideal gas with gamma = 1.4 expands isentropically from 500 kPa to 100 kPa. "
                "Express the final temperature in terms of initial temperature."
            ),
            8.0,
            4,
            0.86,
        ),
        (
            topic_conduction,
            (
                "Derive the steady-state heat flux through a two-layer composite wall using "
                "the thermal resistance analogy."
            ),
            8.0,
            5,
            0.88,
        ),
        (
            topic_convection_rad,
            (
                "A hot plate at 500 K loses heat to ambient air at 300 K by convection and "
                "radiation. Write the combined heat-loss expression."
            ),
            6.0,
            6,
            0.84,
        ),
    ]
    for topic, q_text, marks, page_num, sim_score in pp_specs:
        pp_q = PastPaperQuestion(
            id=generate_uuid(),
            subject_id=subject.id,
            document_id=doc_paper.id,
            raw_question_text=q_text,
            marks=marks,
            page_number=page_num,
            extraction_confidence=0.95,
        )
        session.add(pp_q)
        await session.flush()
        session.add(
            QuestionTopicMapping(
                question_id=pp_q.id,
                topic_id=topic.id,
                similarity_score=sim_score,
                weight_share=1.0,
                mapping_method="embedding",
            )
        )

    # 5. Evaluated Diagnostic Quiz Attempt + Questions + Answers + Mastery Snapshots
    attempt = QuizAttempt(
        id=generate_uuid(),
        subject_id=subject.id,
        user_id=demo_user.id,
        attempt_number=1,
        mode="diagnostic",
        status="EVALUATED",
        overall_accuracy=0.5917,
        started_at=now - timedelta(hours=2),
        completed_at=now - timedelta(hours=1, minutes=40),
    )
    session.add(attempt)
    await session.flush()

    quiz_specs: list[
        tuple[
            Topic,
            str,
            str,
            list[str] | None,
            str,
            list[dict[str, object]] | None,
            float,
            str,
            float,
            str,
            str | None,
            str,
        ]
    ] = [
        (
            topic_first_law,
            "mcq",
            (
                "In a closed system where 80 kJ of heat enters and 35 kJ of work is done by "
                "the system, what is delta U?"
            ),
            ["+45 kJ", "+115 kJ", "-45 kJ", "-115 kJ"],
            "+45 kJ",
            None,
            1.0,
            "+45 kJ",
            0.90,
            "Correct application of delta U = Q - W (+80 - 35 = +45 kJ).",
            None,
            "STRONG",
        ),
        (
            topic_second_law,
            "short_answer",
            "Why can an adiabatic process still exhibit positive entropy change (delta S > 0)?",
            None,
            (
                "Even when Q = 0, internal irreversibilities such as friction or unrestrained "
                "expansion generate positive entropy (S_gen > 0), so dS = delta S_gen > 0."
            ),
            [
                {"criterion": "Identifies Q = 0 for adiabatic boundary", "marks": 1.0},
                {"criterion": "Identifies internal irreversibility / S_gen > 0", "marks": 1.0},
            ],
            2.0,
            "Because heat is zero so entropy only stays constant if no temperature drop occurs.",
            0.30,
            (
                "Partial credit: noted Q = 0, but missed entropy generation S_gen > 0 "
                "due to internal irreversibilities."
            ),
            "Conflates adiabatic (Q = 0) with reversible/isentropic (S_gen = 0).",
            "WEAK",
        ),
        (
            topic_cycles,
            "mcq",
            (
                "A Carnot engine operates between 600 K and 300 K. "
                "What is its maximum thermal efficiency?"
            ),
            ["25%", "50%", "66.7%", "75%"],
            "50%",
            None,
            1.0,
            "75%",
            0.25,
            "Incorrect: eta_max = 1 - T_C / T_H = 1 - 300/600 = 50%.",
            "Inverted or misapplied temperature ratio in Carnot efficiency formula.",
            "WEAK",
        ),
        (
            topic_ideal_gas,
            "short_answer",
            (
                "State the P-V relation for a reversible adiabatic process of an ideal gas "
                "and explain why delta U = 0 in an isothermal process."
            ),
            None,
            (
                "Reversible adiabatic follows P*V^gamma = constant (gamma = c_p/c_v). "
                "In an isothermal process T is constant, and ideal gas internal energy "
                "depends only on T, so delta U = 0."
            ),
            [
                {"criterion": "States P*V^gamma = constant", "marks": 1.0},
                {"criterion": "Explains u(T) implies delta U = 0 at constant T", "marks": 1.0},
            ],
            2.0,
            "P*V^gamma = constant for adiabatic; isothermal means no temperature change.",
            0.65,
            (
                "Correctly stated P*V^gamma = constant, but did not explicitly connect "
                "constant T to u(T) -> delta U = 0."
            ),
            (
                "Incomplete linkage between ideal gas internal energy dependence on T "
                "and zero delta U."
            ),
            "MEDIUM",
        ),
        (
            topic_conduction,
            "short_answer",
            (
                "Write the conductive thermal resistance of a plane wall of thickness L, "
                "thermal conductivity k, and area A, and state how two layers in series combine."
            ),
            None,
            "R_cond = L / (k * A). Series wall layers add directly: R_total = R1 + R2.",
            [
                {"criterion": "Correct expression R_cond = L / (k * A)", "marks": 1.0},
                {"criterion": "States series resistances sum directly", "marks": 1.0},
            ],
            2.0,
            "R = L / (k * A), and series walls combine like electrical resistors.",
            0.60,
            (
                "Correct resistance formula and analogy; write out R_total = R1 + R2 "
                "explicitly on exams."
            ),
            "Needs explicit algebraic expression for total series resistance.",
            "MEDIUM",
        ),
        (
            topic_convection_rad,
            "mcq",
            (
                "In the Stefan-Boltzmann law E = epsilon * sigma * A * T_s^4, "
                "which temperature unit MUST be used for T_s?"
            ),
            ["Degrees Celsius", "Kelvin", "Degrees Fahrenheit", "Any linear scale"],
            "Kelvin",
            None,
            1.0,
            "Kelvin",
            0.85,
            (
                "Correct: absolute temperature in Kelvin is mandatory for fourth-power "
                "radiation calculations."
            ),
            None,
            "STRONG",
        ),
    ]

    total_awarded = 0.0
    total_max = 0.0
    snapshots: list[TopicMasterySnapshot] = []

    for (
        topic,
        q_type,
        prompt,
        options,
        correct_ans,
        rubric,
        max_marks,
        student_ans,
        accuracy,
        feedback,
        misconception,
        gap_status,
    ) in quiz_specs:
        cited_chunk = note_chunks_by_topic_id[topic.id]
        qq = QuizQuestion(
            id=generate_uuid(),
            attempt_id=attempt.id,
            topic_id=topic.id,
            question_type=q_type,
            prompt=prompt,
            options_json=json.dumps(options) if options is not None else None,
            correct_answer=correct_ans,
            rubric_json=json.dumps(rubric) if rubric is not None else None,
            max_marks=max_marks,
            cited_chunk_ids_json=json.dumps([cited_chunk.id]),
            citation_verified=True,
        )
        session.add(qq)
        await session.flush()

        awarded = round(max_marks * accuracy, 4)
        total_awarded += awarded
        total_max += max_marks

        session.add(
            QuizAnswer(
                id=generate_uuid(),
                quiz_question_id=qq.id,
                attempt_id=attempt.id,
                student_answer=student_ans,
                awarded_marks=awarded,
                accuracy=accuracy,
                evaluation_feedback=feedback,
                diagnostic_misconception=misconception,
                evaluated_at=attempt.completed_at,
            )
        )

        priority_score = round((1.0 - accuracy) * topic.exam_weightage, 4)
        snapshots.append(
            TopicMasterySnapshot(
                id=generate_uuid(),
                subject_id=subject.id,
                topic_id=topic.id,
                attempt_id=attempt.id,
                raw_accuracy=accuracy,
                ema_accuracy=accuracy,
                gap_status=gap_status,
                diagnostic_reason=misconception or feedback,
                priority_score=priority_score,
            )
        )

    attempt.overall_accuracy = round(total_awarded / total_max, 4)
    session.add_all(snapshots)
    await session.flush()

    # 6. Active Adaptive Revision Plan with daily study blocks
    plan = RevisionPlan(
        id=generate_uuid(),
        subject_id=subject.id,
        version=1,
        triggered_by_attempt_id=attempt.id,
        exam_date=subject.exam_date,
        daily_minutes=subject.daily_study_minutes,
        status="ACTIVE",
    )
    session.add(plan)
    await session.flush()

    plan_items = [
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_cycles.id,
            scheduled_date=today,
            allocated_minutes=45,
            task_type="concept_review",
            status="PENDING",
        ),
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_second_law.id,
            scheduled_date=today,
            allocated_minutes=45,
            task_type="guided_practice",
            status="PENDING",
        ),
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_conduction.id,
            scheduled_date=today + timedelta(days=1),
            allocated_minutes=45,
            task_type="problem_drill",
            status="PENDING",
        ),
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_ideal_gas.id,
            scheduled_date=today + timedelta(days=1),
            allocated_minutes=30,
            task_type="problem_drill",
            status="PENDING",
        ),
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_first_law.id,
            scheduled_date=today + timedelta(days=1),
            allocated_minutes=15,
            task_type="spaced_maintenance",
            status="PENDING",
        ),
        RevisionPlanItem(
            id=generate_uuid(),
            plan_id=plan.id,
            subject_id=subject.id,
            topic_id=topic_convection_rad.id,
            scheduled_date=today + timedelta(days=2),
            allocated_minutes=15,
            task_type="spaced_maintenance",
            status="PENDING",
        ),
    ]
    session.add_all(plan_items)
    await session.flush()

    return SeedDemoResult(
        user=demo_user,
        subject_id=subject.id,
        created=True,
        reset_performed=reset,
    )


async def _run_cli(reset: bool) -> None:
    try:
        async with write_session() as session:
            result = await seed_demo_workspace(session, reset=reset)
        if result.reset_performed:
            action = "reset"
        elif result.created:
            action = "created"
        else:
            action = "verified"
        print(
            f"Demo workspace {action}: user={result.user.email} "
            f"user_id={result.user.id} subject_id={result.subject_id}"
        )
    finally:
        await dispose_engine()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed GapFinder AI demo workspace.")
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Reset the demo user's workspace back to the clean seeded state.",
    )
    args = parser.parse_args()
    asyncio.run(_run_cli(reset=args.reset))


if __name__ == "__main__":
    main()
