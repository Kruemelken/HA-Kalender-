from __future__ import annotations

from datetime import date, datetime, timedelta
from uuid import uuid4

from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, STORAGE_KEY, STORAGE_VERSION

PLATFORMS = ["calendar"]


def _parse_date(value: str, hass: HomeAssistant) -> date | datetime:
    """Parse a date or ISO datetime supplied to a calendar service."""
    if "T" not in value:
        return date.fromisoformat(value)
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt_util.get_time_zone(hass.config.time_zone))
    return parsed


def _serialize(value: date | datetime) -> str:
    return value.isoformat()


def _validate_event(start: date | datetime, end: date | datetime) -> None:
    """Ensure the event has a positive duration and matching date/time types."""
    if isinstance(start, datetime) != isinstance(end, datetime):
        raise HomeAssistantError("Start and end must both be dates or both be date-times")
    if end <= start:
        raise HomeAssistantError("The event end must be after its start")


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    return True


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
    data = await store.async_load() or {"events": []}
    hass.data.setdefault(DOMAIN, {})["store"] = store
    hass.data[DOMAIN]["data"] = data

    async def save() -> None:
        await store.async_save(data)

    async def create_event(call: ServiceCall) -> None:
        summary = call.data["summary"].strip()
        if not summary:
            raise HomeAssistantError("A calendar event needs a title")
        start_raw = call.data.get("start_date_time") or call.data.get("start_date")
        end_raw = call.data.get("end_date_time") or call.data.get("end_date")
        if not start_raw:
            raise HomeAssistantError("start_date_time or start_date is required")
        start = _parse_date(start_raw, hass)
        end = _parse_date(end_raw, hass) if end_raw else (
            start + timedelta(hours=1)
            if isinstance(start, datetime)
            else start + timedelta(days=1)
        )
        _validate_event(start, end)
        data["events"].append(
            {
                "uid": str(uuid4()),
                "summary": summary,
                "start": _serialize(start),
                "end": _serialize(end),
                "description": call.data.get("description", ""),
                "location": call.data.get("location", ""),
            }
        )
        await save()
        hass.bus.async_fire(f"{DOMAIN}_updated")

    async def delete_event(call: ServiceCall) -> None:
        uid = call.data["uid"]
        data["events"] = [event for event in data["events"] if event["uid"] != uid]
        await save()
        hass.bus.async_fire(f"{DOMAIN}_updated")

    async def update_event(call: ServiceCall) -> None:
        uid = call.data["uid"]
        event = next((item for item in data["events"] if item["uid"] == uid), None)
        if event is None:
            raise HomeAssistantError(f"Unknown calendar event: {uid}")
        updated = dict(event)
        for key in ("summary", "description", "location"):
            if key in call.data:
                updated[key] = call.data[key].strip() if key == "summary" else call.data[key]
        for source in ("start_date_time", "start_date"):
            if source in call.data:
                updated["start"] = _serialize(_parse_date(call.data[source], hass))
        for source in ("end_date_time", "end_date"):
            if source in call.data:
                updated["end"] = _serialize(_parse_date(call.data[source], hass))
        if not updated["summary"]:
            raise HomeAssistantError("A calendar event needs a title")
        _validate_event(
            _parse_date(updated["start"], hass),
            _parse_date(updated["end"], hass),
        )
        event.update(updated)
        await save()
        hass.bus.async_fire(f"{DOMAIN}_updated")

    hass.services.async_register(DOMAIN, "create_event", create_event)
    hass.services.async_register(DOMAIN, "update_event", update_event)
    hass.services.async_register(DOMAIN, "delete_event", delete_event)

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        for service in ("create_event", "update_event", "delete_event"):
            hass.services.async_remove(DOMAIN, service)
        hass.data.pop(DOMAIN, None)
    return unloaded
