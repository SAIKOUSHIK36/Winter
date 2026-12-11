"""FastAPI application for Smart Queue Waiting-Time Prediction & Live Analytics."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timedelta
import random
from typing import Optional

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import case
from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine, get_db
from app.models import QueueState, Token, utcnow_naive
from app.schemas import (
    AnalyticsKPIs,
    AnalyticsResponse,
    CapacityCurvePoint,
    CounterComparisonPoint,
    HourlyTrendPoint,
    JoinQueueRequest,
    JoinQueueResponse,
    NextTokenResponse,
    PredActualPoint,
    QueueResponse,
    ServiceBreakdownPoint,
    TokenOut,
    UpdateCountersRequest,
)
from ml.train import (
    SERVICE_TYPES,
    get_model,
    get_model_metrics,
    predict_batch,
    predict_wait_time,
)

SERVICE_PREFIX = {
    "General": "G",
    "Priority": "P",
    "Support": "S",
}


def _get_or_create_state(db: Session) -> QueueState:
    state = db.query(QueueState).filter(QueueState.id == 1).first()
    if state is None:
        state = QueueState(id=1, active_counters=2, next_sequence=101, updated_at=utcnow_naive())
        db.add(state)
        db.flush()
    return state


def _ordered_waiting_tokens(db: Session) -> list[Token]:
    priority_order = case((Token.service_type == "Priority", 0), else_=1)
    return (
        db.query(Token)
        .filter(Token.status == "waiting")
        .order_by(priority_order.asc(), Token.id.asc())
        .all()
    )


def _recalculate_wait_times(db: Session, active_counters: int) -> list[Token]:
    waiting = _ordered_waiting_tokens(db)
    current_hour = datetime.now().hour
    for idx, tok in enumerate(waiting):
        tok.predicted_wait_minutes = predict_wait_time(
            people_ahead=idx,
            active_counters=active_counters,
            service_type=tok.service_type,
            hour_of_day=current_hour,
        )
    db.flush()
    return waiting


def _serialize_token(token: Token, people_ahead: int = 0) -> TokenOut:
    return TokenOut(
        id=token.id,
        token_number=token.token_number,
        client_name=token.client_name,
        service_type=token.service_type,
        status=token.status,
        people_ahead=people_ahead,
        initial_predicted_wait_minutes=token.initial_predicted_wait_minutes,
        predicted_wait_minutes=token.predicted_wait_minutes,
        actual_wait_minutes=token.actual_wait_minutes,
        created_at=token.created_at.isoformat() + "Z",
    )


def _classify_congestion(wait_mins: int, people_in_queue: int, active_counters: int) -> str:
    load = people_in_queue / max(1, active_counters)
    if wait_mins >= 18 or load >= 4.5:
        return "High"
    if wait_mins >= 8 or load >= 2.0:
        return "Moderate"
    return "Low"


def _compute_preview_waits(waiting: list[Token], active_counters: int) -> dict[str, int]:
    current_hour = datetime.now().hour
    priority_ahead = sum(1 for t in waiting if t.service_type == "Priority")
    standard_ahead = len(waiting)
    return {
        "General": predict_wait_time(standard_ahead, active_counters, "General", current_hour),
        "Priority": predict_wait_time(priority_ahead, active_counters, "Priority", current_hour),
        "Support": predict_wait_time(standard_ahead, active_counters, "Support", current_hour),
    }


def _build_queue_response(db: Session) -> QueueResponse:
    state = _get_or_create_state(db)
    waiting = _recalculate_wait_times(db, state.active_counters)
    now_serving_model = (
        db.query(Token)
        .filter(Token.status == "serving")
        .order_by(Token.id.desc())
        .first()
    )
    db.commit()

    waiting_out = [_serialize_token(tok, people_ahead=idx) for idx, tok in enumerate(waiting)]
    serving_out = _serialize_token(now_serving_model, people_ahead=0) if now_serving_model else None
    previews = _compute_preview_waits(waiting, state.active_counters)
    congestion = _classify_congestion(previews["General"], len(waiting_out), state.active_counters)

    return QueueResponse(
        now_serving=serving_out,
        waiting_tokens=waiting_out,
        people_in_queue=len(waiting_out),
        active_counters=state.active_counters,
        congestion_level=congestion,
        preview_waits=previews,
    )


def seed_initial_queue(db: Session) -> None:
    """Seed initial state with historical served logs, 1 serving token, and 3 waiting tokens."""
    if db.query(Token).count() > 0:
        _get_or_create_state(db)
        db.commit()
        return

    rng = random.Random(42)
    now_utc = utcnow_naive()
    local_hour = datetime.now().hour
    state = QueueState(id=1, active_counters=2, next_sequence=105, updated_at=now_utc)
    db.add(state)

    # 14 historical served tokens earlier today so graphs look rich on launch
    historical_rows = [
        (8, "General", "Noah Kim", 2, 2),
        (8, "Support", "Sofia Garcia", 3, 2),
        (9, "Priority", "Elena Wright", 4, 2),
        (9, "General", "Ethan Ross", 5, 2),
        (10, "Support", "Chloe Dubois", 7, 2),
        (10, "General", "Lucas Reed", 8, 2),
        (10, "Priority", "Dr. Kapoor", 8, 3),
        (11, "General", "Zara Ali", 9, 3),
        (11, "Support", "Owen Murphy", 7, 3),
        (12, "General", "Hannah Park", 5, 2),
        (12, "Priority", "Clara Bell", 4, 2),
        (13, "Support", "Mateo Silva", 6, 2),
        (14, "General", "Nadia Volkov", 7, 3),
        (14, "General", "Julian Cox", 5, 3),
    ]

    for idx, (hr, svc, name, ahead, counters) in enumerate(historical_rows):
        pred = predict_wait_time(ahead, counters, svc, hr)
        actual = max(1, int(round(pred + rng.uniform(-1.8, 2.0))))
        created = now_utc - timedelta(minutes=200 - idx * 11 + actual)
        served = created + timedelta(minutes=actual)
        db.add(
            Token(
                token_number=f"H-{80 + idx}",
                client_name=name,
                service_type=svc,
                status="served",
                initial_predicted_wait_minutes=pred,
                predicted_wait_minutes=pred,
                actual_wait_minutes=actual,
                joined_hour=hr,
                created_at=created,
                served_at=served,
            )
        )

    # Active serving token + 3 waiting tokens (preserving clean initial queue)
    serving_pred = predict_wait_time(1, 2, "General", local_hour)
    initial_tokens = [
        Token(
            token_number="G-101",
            client_name="Alex Morgan",
            service_type="General",
            status="serving",
            initial_predicted_wait_minutes=serving_pred,
            predicted_wait_minutes=serving_pred,
            actual_wait_minutes=max(1, serving_pred),
            joined_hour=local_hour,
            created_at=now_utc - timedelta(minutes=5),
        ),
        Token(
            token_number="P-102",
            client_name="Maya Lin",
            service_type="Priority",
            status="waiting",
            initial_predicted_wait_minutes=predict_wait_time(0, 2, "Priority", local_hour),
            predicted_wait_minutes=2,
            joined_hour=local_hour,
            created_at=now_utc - timedelta(minutes=3),
        ),
        Token(
            token_number="G-103",
            client_name="Liam Brooks",
            service_type="General",
            status="waiting",
            initial_predicted_wait_minutes=predict_wait_time(1, 2, "General", local_hour),
            predicted_wait_minutes=5,
            joined_hour=local_hour,
            created_at=now_utc - timedelta(minutes=2),
        ),
        Token(
            token_number="S-104",
            client_name="Priya Patel",
            service_type="Support",
            status="waiting",
            initial_predicted_wait_minutes=predict_wait_time(2, 2, "Support", local_hour),
            predicted_wait_minutes=9,
            joined_hour=local_hour,
            created_at=now_utc - timedelta(minutes=1),
        ),
    ]
    db.add_all(initial_tokens)
    db.flush()
    _recalculate_wait_times(db, state.active_counters)
    db.commit()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_model()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_queue(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Smart Queue Waiting-Time Prediction API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/queue", response_model=QueueResponse)
def get_queue(db: Session = Depends(get_db)) -> QueueResponse:
    """Return active token, waiting tokens, active counters, and updated ML predictions."""
    return _build_queue_response(db)


@app.post("/api/queue/join", response_model=JoinQueueResponse)
def join_queue(payload: JoinQueueRequest, db: Session = Depends(get_db)) -> JoinQueueResponse:
    """Generate sequential token, predict wait time with ML, save to SQLite, and return."""
    state = _get_or_create_state(db)
    prefix = SERVICE_PREFIX.get(payload.service_type, "G")
    token_number = f"{prefix}-{state.next_sequence}"
    state.next_sequence += 1
    state.updated_at = utcnow_naive()

    existing_waiting = _ordered_waiting_tokens(db)
    ahead = (
        sum(1 for t in existing_waiting if t.service_type == "Priority")
        if payload.service_type == "Priority"
        else len(existing_waiting)
    )
    local_hour = datetime.now().hour
    initial_pred = predict_wait_time(
        people_ahead=ahead,
        active_counters=state.active_counters,
        service_type=payload.service_type,
        hour_of_day=local_hour,
    )

    new_token = Token(
        token_number=token_number,
        client_name=payload.client_name or "Guest",
        service_type=payload.service_type,
        status="waiting",
        initial_predicted_wait_minutes=initial_pred,
        predicted_wait_minutes=initial_pred,
        joined_hour=local_hour,
        created_at=utcnow_naive(),
    )
    db.add(new_token)
    db.flush()

    queue_resp = _build_queue_response(db)
    created_out = next(
        (t for t in queue_resp.waiting_tokens if t.id == new_token.id),
        _serialize_token(new_token, people_ahead=ahead),
    )

    return JoinQueueResponse(token=created_out, queue=queue_resp)


@app.post("/api/queue/next", response_model=NextTokenResponse)
def serve_next_token(db: Session = Depends(get_db)) -> NextTokenResponse:
    """Mark current token as served, advance queue to next token, and recalculate waits."""
    now_utc = utcnow_naive()
    current_serving = (
        db.query(Token)
        .filter(Token.status == "serving")
        .order_by(Token.id.desc())
        .first()
    )
    served_out: Optional[TokenOut] = None

    if current_serving is not None:
        current_serving.status = "served"
        current_serving.served_at = now_utc
        if current_serving.actual_wait_minutes is None:
            elapsed_mins = (now_utc - current_serving.created_at).total_seconds() / 60.0
            current_serving.actual_wait_minutes = max(1, int(round(elapsed_mins)))
        served_out = _serialize_token(current_serving, people_ahead=0)

    waiting = _ordered_waiting_tokens(db)
    if waiting:
        next_tok = waiting[0]
        next_tok.status = "serving"
        elapsed_wait = (now_utc - next_tok.created_at).total_seconds() / 60.0
        next_tok.actual_wait_minutes = max(1, int(round(elapsed_wait)))

    db.flush()
    queue_resp = _build_queue_response(db)

    return NextTokenResponse(
        served_token=served_out,
        now_serving=queue_resp.now_serving,
        queue=queue_resp,
    )


@app.post("/api/counters", response_model=QueueResponse)
def update_counters(
    payload: UpdateCountersRequest,
    db: Session = Depends(get_db),
) -> QueueResponse:
    """Update number of active counters (1-5) and recalculate predicted wait times."""
    state = _get_or_create_state(db)
    state.active_counters = payload.active_counters
    state.updated_at = utcnow_naive()
    db.flush()
    return _build_queue_response(db)


@app.get("/api/analytics", response_model=AnalyticsResponse)
def get_analytics(db: Session = Depends(get_db)) -> AnalyticsResponse:
    """Return KPIs, hourly trends, predicted vs actual comparison, and ML capacity curves."""
    state = _get_or_create_state(db)
    waiting_count = db.query(Token).filter(Token.status == "waiting").count()
    served_tokens = (
        db.query(Token)
        .filter(Token.status == "served", Token.actual_wait_minutes.isnot(None))
        .order_by(Token.id.asc())
        .all()
    )

    if served_tokens:
        avg_wait = round(
            sum(t.actual_wait_minutes for t in served_tokens) / len(served_tokens), 1
        )
        live_mae = round(
            sum(
                abs(t.actual_wait_minutes - t.initial_predicted_wait_minutes)
                for t in served_tokens
            )
            / len(served_tokens),
            2,
        )
    else:
        avg_wait = 0.0
        live_mae = 0.0

    # Hourly wait trends
    hourly_buckets: dict[int, list[Token]] = {}
    for tok in served_tokens:
        hourly_buckets.setdefault(int(tok.joined_hour), []).append(tok)

    hourly_trends = []
    for hr in sorted(hourly_buckets.keys()):
        items = hourly_buckets[hr]
        hourly_trends.append(
            HourlyTrendPoint(
                hour=hr,
                label=f"{hr:02d}:00",
                avg_wait=round(sum(t.actual_wait_minutes for t in items) / len(items), 1),
                avg_predicted=round(
                    sum(t.initial_predicted_wait_minutes for t in items) / len(items), 1
                ),
                count=len(items),
            )
        )

    # Recent predicted vs actual
    predicted_vs_actual = [
        PredActualPoint(
            token_number=t.token_number,
            service_type=t.service_type,
            predicted_wait=t.initial_predicted_wait_minutes,
            actual_wait=t.actual_wait_minutes,
        )
        for t in served_tokens[-14:]
    ]

    # Live ML Capacity Curve (how wait scales with people ahead across 1..4 counters)
    current_hour = datetime.now().hour
    curve_rows = []
    for ahead in range(0, 13, 2):
        for c in (1, 2, 3, 4):
            curve_rows.append(
                {
                    "people_ahead": ahead,
                    "active_counters": c,
                    "service_type": "General",
                    "hour_of_day": current_hour,
                }
            )
    curve_preds = predict_batch(curve_rows)
    capacity_curve = []
    for idx, ahead in enumerate(range(0, 13, 2)):
        offset = idx * 4
        capacity_curve.append(
            CapacityCurvePoint(
                people_ahead=ahead,
                counters_1=curve_preds[offset],
                counters_2=curve_preds[offset + 1],
                counters_3=curve_preds[offset + 2],
                counters_4=curve_preds[offset + 3],
            )
        )

    # Counter comparison for current queue depth across 1..5 counters
    comp_rows = [
        {
            "people_ahead": max(0, waiting_count),
            "active_counters": c,
            "service_type": "General",
            "hour_of_day": current_hour,
        }
        for c in range(1, 6)
    ]
    comp_preds = predict_batch(comp_rows)
    counter_comparison = [
        CounterComparisonPoint(
            counters=c,
            label=f"{c} {'Desk' if c == 1 else 'Desks'}",
            estimated_wait=comp_preds[c - 1],
            is_current=(c == state.active_counters),
        )
        for c in range(1, 6)
    ]

    # Service breakdown
    service_breakdown = []
    for svc in SERVICE_TYPES:
        svc_items = [t for t in served_tokens if t.service_type == svc]
        svc_avg = (
            round(sum(t.actual_wait_minutes for t in svc_items) / len(svc_items), 1)
            if svc_items
            else 0.0
        )
        service_breakdown.append(
            ServiceBreakdownPoint(
                service_type=svc,
                count=len(svc_items),
                avg_wait_minutes=svc_avg,
            )
        )

    metrics = get_model_metrics()
    kpis = AnalyticsKPIs(
        avg_wait_minutes=avg_wait,
        total_served_today=len(served_tokens),
        waiting_now=waiting_count,
        active_counters=state.active_counters,
        prediction_mae=live_mae if served_tokens else float(metrics.get("mae", 2.47)),
        model_r2_pct=round(float(metrics.get("r2", 0.9836)) * 100.0, 1),
    )

    return AnalyticsResponse(
        kpis=kpis,
        hourly_trends=hourly_trends,
        predicted_vs_actual=predicted_vs_actual,
        capacity_curve=capacity_curve,
        counter_comparison=counter_comparison,
        service_breakdown=service_breakdown,
    )
