from pathlib import Path

from fastapi.testclient import TestClient

from backend.diagnostic import classify_topic_gap
from backend.ingestion import extract_chunks_from_file
from backend.main import app


def test_health_and_demo_auth():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        body = health.json()
        assert body["status"] == "ok"
        assert body["database_ok"] is True
        assert body["vector_store_ok"] is True

        login_resp = client.post(
            "/api/auth/login",
            json={"email": "student@demo.com", "password": "demo123"},
        )
        assert login_resp.status_code == 200
        token = login_resp.json()["access_token"]
        assert login_resp.json()["user"]["email"] == "student@demo.com"

        me_resp = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "student@demo.com"

        bad_login = client.post(
            "/api/auth/login",
            json={"email": "student@demo.com", "password": "wrong"},
        )
        assert bad_login.status_code == 401


def test_gap_classifier():
    weak = classify_topic_gap(correct=1, total=4, exam_frequency=5)
    assert weak["status"] == "Weak"
    assert weak["badge_color"] == "red"
    assert weak["accuracy_pct"] == 25.0
    assert weak["priority_score"] == 1.5

    med = classify_topic_gap(correct=3, total=5, exam_frequency=0)
    assert med["status"] == "Medium"
    assert med["badge_color"] == "yellow"

    strong = classify_topic_gap(correct=9, total=10, exam_frequency=3)
    assert strong["status"] == "Strong"
    assert strong["badge_color"] == "green"


def test_txt_chunk_extraction(tmp_path: Path):
    sample = tmp_path / "notes.txt"
    sample.write_text("Photosynthesis light reaction occurs in thylakoid membranes. " * 20)
    pages, chunks = extract_chunks_from_file(sample, filename="notes.txt", doc_type="notes")
    assert pages == 1
    assert len(chunks) >= 2
    assert chunks[0]["metadata"]["filename"] == "notes.txt"
    assert chunks[0]["metadata"]["doc_type"] == "notes"
    assert chunks[0]["metadata"]["page"] == 1
