from __future__ import annotations

import asyncio
from typing import Any, Dict, Iterable, List, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

MESSAGES_URL = "https://owpublic.blob.core.windows.net/tech-task/messages/current-period"
REPORT_URL_TEMPLATE = "https://owpublic.blob.core.windows.net/tech-task/reports/{report_id}"

BASE_MODEL_RATE = 40
TOKENS_PER_CHAR = 1 / 4
MIN_CREDITS = 1.0


class UsageItem(BaseModel):
    message_id: int
    timestamp: str
    report_name: Optional[str] = None
    credits_used: float


class UsageResponse(BaseModel):
    usage: List[UsageItem]


app = FastAPI(title="Orbital Usage API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def estimate_message_credits(message_text: str) -> float:
    estimated_tokens = len(message_text) * TOKENS_PER_CHAR
    raw_credits = (estimated_tokens / 100) * BASE_MODEL_RATE
    rounded = round(raw_credits, 2)
    return max(MIN_CREDITS, rounded)


def extract_report_fields(payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not payload:
        return None

    name = payload.get("name") or payload.get("report_name")
    credits = (
        payload.get("credit_cost")
        if payload.get("credit_cost") is not None
        else payload.get("credits")
    )
    if credits is None:
        credits = payload.get("credits_used")

    if name is None or credits is None:
        return None

    try:
        credits_value = float(credits)
    except (TypeError, ValueError):
        return None

    return {"name": name, "credits_used": round(credits_value, 2)}


async def fetch_messages(client: httpx.AsyncClient) -> List[Dict[str, Any]]:
    response = await client.get(MESSAGES_URL)
    try:
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Failed to fetch messages") from exc

    data = response.json()
    if isinstance(data, dict) and isinstance(data.get("messages"), list):
        return data["messages"]
    if isinstance(data, list):
        return data
    raise HTTPException(status_code=502, detail="Unexpected messages payload")


async def fetch_report(
    client: httpx.AsyncClient, report_id: Any
) -> Optional[Dict[str, Any]]:
    response = await client.get(REPORT_URL_TEMPLATE.format(report_id=report_id))
    if response.status_code != 200:
        return None

    payload = response.json()
    if not isinstance(payload, dict):
        return None

    return extract_report_fields(payload)


async def hydrate_reports(
    client: httpx.AsyncClient, report_ids: Iterable[Any]
) -> Dict[Any, Dict[str, Any]]:
    tasks = [fetch_report(client, report_id) for report_id in report_ids]
    results = await asyncio.gather(*tasks, return_exceptions=False)
    report_map: Dict[Any, Dict[str, Any]] = {}
    for report_id, report in zip(report_ids, results):
        if report is not None:
            report_map[report_id] = report
    return report_map


@app.get("/usage", response_model=UsageResponse, response_model_exclude_none=True)
async def get_usage() -> UsageResponse:
    async with httpx.AsyncClient(timeout=10) as client:
        messages = await fetch_messages(client)
        report_ids = [msg.get("report_id") for msg in messages if msg.get("report_id") is not None]
        unique_report_ids = list(dict.fromkeys(report_ids))
        report_map = await hydrate_reports(client, unique_report_ids)

    usage: List[UsageItem] = []
    for message in messages:
        message_id = message.get("id")
        timestamp = message.get("timestamp")
        report_id = message.get("report_id")
        text = message.get("text", "") or ""

        report = report_map.get(report_id) if report_id is not None else None
        if report:
            credits_used = report["credits_used"]
            report_name = report["name"]
        else:
            credits_used = estimate_message_credits(text)
            report_name = None

        usage.append(
            UsageItem(
                message_id=message_id,
                timestamp=timestamp,
                report_name=report_name,
                credits_used=credits_used,
            )
        )

    return UsageResponse(usage=usage)
