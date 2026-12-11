"""Tests for RandomForest wait-time predictor, queue API, and analytics."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import database as app_database
from app import main as app_main
from app.database import Base, get_db


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    db_file = tmp_path_factory.mktemp("db") / "test_queue.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    orig_engine = app_database.engine
    orig_session = app_database.SessionLocal
    orig_main_engine = app_main.engine
    orig_main_session = app_main.SessionLocal

    app_database.engine = test_engine
    app_database.SessionLocal = TestingSessionLocal
    app_main.engine = test_engine
    app_main.SessionLocal = TestingSessionLocal

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app_main.app.dependency_overrides[get_db] = override_get_db

    db = TestingSessionLocal()
    try:
        app_main.seed_initial_queue(db)
    finally:
        db.close()

    try:
        with TestClient(app_main.app) as test_client:
            yield test_client
    finally:
        app_main.app.dependency_overrides.clear()
        app_database.engine = orig_engine
        app_database.SessionLocal = orig_session
        app_main.engine = orig_main_engine
        app_main.SessionLocal = orig_main_session
        test_engine.dispose()


def test_initial_seeded_queue(client: TestClient) -> None:
    res = client.get("/api/queue")
    assert res.status_code == 200
    data = res.json()
    assert data["now_serving"]["token_number"] == "G-101"
    assert data["people_in_queue"] == 3
    assert data["active_counters"] == 2
    assert len(data["waiting_tokens"]) == 3
    assert set(data["preview_waits"].keys()) == {"General", "Priority", "Support"}


def test_join_adjust_counters_and_serve_next(client: TestClient) -> None:
    join_res = client.post(
        "/api/queue/join",
        json={"client_name": "Sarah", "service_type": "Support"},
    )
    assert join_res.status_code == 200
    joined = join_res.json()
    assert joined["token"]["token_number"] == "S-105"
    assert joined["token"]["people_ahead"] == 3
    assert joined["token"]["predicted_wait_minutes"] >= 1
    assert joined["queue"]["people_in_queue"] == 4

    wait_at_2_counters = joined["token"]["predicted_wait_minutes"]

    c1_res = client.post("/api/counters", json={"active_counters": 1})
    assert c1_res.status_code == 200
    assert c1_res.json()["active_counters"] == 1
    sarah_at_1 = next(
        t for t in c1_res.json()["waiting_tokens"] if t["token_number"] == "S-105"
    )
    assert sarah_at_1["predicted_wait_minutes"] >= wait_at_2_counters

    c4_res = client.post("/api/counters", json={"active_counters": 4})
    assert c4_res.status_code == 200
    assert c4_res.json()["active_counters"] == 4
    sarah_at_4 = next(
        t for t in c4_res.json()["waiting_tokens"] if t["token_number"] == "S-105"
    )
    assert sarah_at_4["predicted_wait_minutes"] <= sarah_at_1["predicted_wait_minutes"]

    next_res = client.post("/api/queue/next")
    assert next_res.status_code == 200
    next_data = next_res.json()
    assert next_data["served_token"]["token_number"] == "G-101"
    assert next_data["now_serving"]["token_number"] == "P-102"
    assert next_data["queue"]["people_in_queue"] == 3


def test_analytics_endpoint(client: TestClient) -> None:
    res = client.get("/api/analytics")
    assert res.status_code == 200
    data = res.json()
    assert data["kpis"]["total_served_today"] >= 14
    assert len(data["hourly_trends"]) > 0
    assert len(data["predicted_vs_actual"]) > 0
    assert len(data["capacity_curve"]) > 0
    assert len(data["counter_comparison"]) == 5
    assert len(data["service_breakdown"]) == 3
