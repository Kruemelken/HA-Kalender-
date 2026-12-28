from __future__ import annotations

from datetime import date, datetime, time, timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.util import dt as dt_util

from .const import DOMAIN


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([PaddyCalendar(hass)])


class PaddyCalendar(CalendarEntity):
    _attr_name = "Paddy Calendar"
    _attr_icon = "mdi:calendar-star"
    _attr_unique_id = "paddy_calendar_local"

    def __init__(self, hass):
        self.hass = hass
        self._attr_event = None
        self._unsub = hass.bus.async_listen(f"{DOMAIN}_updated", self._handle_update)

    @property
    def event(self):
        return self._attr_event

    @property
    def native_value(self):
        return self._attr_event.start if self._attr_event else None

    async def _handle_update(self, event):
        await self.async_update()
        self.async_write_ha_state()

    async def async_get_events(self, hass, start_date, end_date):
        records = hass.data[DOMAIN]["data"]["events"]
        found = []
        timezone = dt_util.get_time_zone(hass.config.time_zone)

        def as_datetime(value):
            if isinstance(value, date) and not isinstance(value, datetime):
                return datetime.combine(value, time.min, tzinfo=timezone)
            if value.tzinfo is None:
                return value.replace(tzinfo=timezone)
            return value

        query_start = as_datetime(start_date)
        query_end = as_datetime(end_date)
        for item in records:
            raw_start, raw_end = item["start"], item["end"]
            start = datetime.fromisoformat(raw_start) if "T" in raw_start else date.fromisoformat(raw_start)
            end = datetime.fromisoformat(raw_end) if "T" in raw_end else date.fromisoformat(raw_end)
            if isinstance(start, datetime):
                start = as_datetime(start)
                end = as_datetime(end)
            if as_datetime(start) < query_end and as_datetime(end) > query_start:
                found.append(CalendarEvent(
                    summary=item["summary"],
                    start=start,
                    end=end,
                    description=item.get("description", ""),
                    location=item.get("location", ""),
                    uid=item["uid"],
                ))
        return sorted(found, key=lambda event: event.start)

    async def async_update(self):
        now = dt_util.now()
        events = await self.async_get_events(self.hass, now, now + timedelta(days=365))
        self._attr_event = events[0] if events else None

    async def async_will_remove_from_hass(self):
        if self._unsub:
            self._unsub()
