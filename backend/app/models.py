"""SQLAlchemy ORM models for queue state and tokens."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Integer, String

from app.database import Base


def utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class QueueState(Base):
    """Stores active counter count and sequential token counter."""

    __tablename__ = "queue_state"

    id = Column(Integer, primary_key=True, default=1)
    active_counters = Column(Integer, nullable=False, default=2)
    next_sequence = Column(Integer, nullable=False, default=101)
    updated_at = Column(DateTime, nullable=False, default=utcnow_naive)


class Token(Base):
    """Represents a client token in serving, waiting, or served state."""

    __tablename__ = "tokens"

    id = Column(Integer, primary_key=True, index=True)
    token_number = Column(String(16), nullable=False, unique=True, index=True)
    client_name = Column(String(64), nullable=False, default="Guest")
    service_type = Column(String(24), nullable=False, default="General")
    status = Column(String(16), nullable=False, default="waiting", index=True)
    initial_predicted_wait_minutes = Column(Integer, nullable=False, default=1)
    predicted_wait_minutes = Column(Integer, nullable=False, default=1)
    actual_wait_minutes = Column(Integer, nullable=True)
    joined_hour = Column(Integer, nullable=False, default=11)
    created_at = Column(DateTime, nullable=False, default=utcnow_naive)
    served_at = Column(DateTime, nullable=True)
