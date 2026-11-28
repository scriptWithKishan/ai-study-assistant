from sqlalchemy.orm import Session

from backend.auth import hash_password
from backend.database import SessionLocal, User, init_db

DEMO_EMAIL = "student@demo.com"
DEMO_PASSWORD = "demo123"
DEMO_NAME = "Alex Rivera (Demo Student)"


def seed_demo_data(db: Session) -> User:
    existing = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if existing:
        return existing

    demo_user = User(
        email=DEMO_EMAIL,
        full_name=DEMO_NAME,
        hashed_password=hash_password(DEMO_PASSWORD),
        role="student",
    )
    db.add(demo_user)
    db.commit()
    db.refresh(demo_user)
    return demo_user


if __name__ == "__main__":
    init_db()
    with SessionLocal() as session:
        user = seed_demo_data(session)
        print(f"Seeded demo user: {user.email} (id={user.id})")
