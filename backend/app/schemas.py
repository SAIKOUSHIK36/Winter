"""Pydantic request and response models for the Smart Queue API."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

ServiceTypeLiteral = Literal["General", "Priority", "Support"]


class JoinQueueRequest(BaseModel):
    client_name: Optional[str] = Field(default="Guest", max_length=60)
    service_type: ServiceTypeLiteral = "General"

    @field_validator("client_name")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> str:
        text = (value or "").strip()
        return text if text else "Guest"


class UpdateCountersRequest(BaseModel):
    active_counters: int = Field(..., ge=1, le=5)


class TokenOut(BaseModel):
    id: int
    token_number: str
    client_name: str
    service_type: str
    status: str
    people_ahead: int
    initial_predicted_wait_minutes: int
    predicted_wait_minutes: int
    actual_wait_minutes: Optional[int] = None
    created_at: str


class QueueResponse(BaseModel):
    now_serving: Optional[TokenOut] = None
    waiting_tokens: list[TokenOut]
    people_in_queue: int
    active_counters: int
    congestion_level: Literal["Low", "Moderate", "High"]
    preview_waits: dict[str, int]


class JoinQueueResponse(BaseModel):
    token: TokenOut
    queue: QueueResponse


class NextTokenResponse(BaseModel):
    served_token: Optional[TokenOut] = None
    now_serving: Optional[TokenOut] = None
    queue: QueueResponse


class AnalyticsKPIs(BaseModel):
    avg_wait_minutes: float
    total_served_today: int
    waiting_now: int
    active_counters: int
    prediction_mae: float
    model_r2_pct: float


class HourlyTrendPoint(BaseModel):
    hour: int
    label: str
    avg_wait: float
    avg_predicted: float
    count: int


class PredActualPoint(BaseModel):
    token_number: str
    service_type: str
    predicted_wait: int
    actual_wait: int


class CapacityCurvePoint(BaseModel):
    people_ahead: int
    counters_1: int
    counters_2: int
    counters_3: int
    counters_4: int


class CounterComparisonPoint(BaseModel):
    counters: int
    label: str
    estimated_wait: int
    is_current: bool


class ServiceBreakdownPoint(BaseModel):
    service_type: str
    count: int
    avg_wait_minutes: float


class AnalyticsResponse(BaseModel):
    kpis: AnalyticsKPIs
    hourly_trends: list[HourlyTrendPoint]
    predicted_vs_actual: list[PredActualPoint]
    capacity_curve: list[CapacityCurvePoint]
    counter_comparison: list[CounterComparisonPoint]
    service_breakdown: list[ServiceBreakdownPoint]
