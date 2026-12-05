"""Small decisions for the Daily (daily.co) phone number, kept apart from Pipecat so they test offline."""

import os
import re


def phone_line(env=os.environ, to: str = "") -> str | None:
    """Which line places a phone call: "daily", "sip", or None when there is no phone line.

    Daily is used when DAILY_API_KEY is set and either CALL_VIA=daily or no SIP account exists.
    Daily dials only US and Canada (+1) numbers, so any other number goes over SIP when there is a SIP account.
    """
    daily = bool(env.get("DAILY_API_KEY"))
    sip = bool(env.get("SIP_USER"))
    outside_daily = bool(re.sub(r"\D", "", to or "")) and not re.sub(r"\D", "", to).startswith("1")
    if sip and outside_daily:
        return "sip"
    if daily and (env.get("CALL_VIA", "").strip().lower() == "daily" or not sip):
        return "daily"
    return "sip" if sip else None


def dialin_call(body: dict) -> dict | None:
    """A call from Daily's pinless dial-in webhook, or None for anything else (such as the {"test": "test"}
    request Daily sends when the config is saved). Only real calls carry callId and callDomain."""
    if not isinstance(body, dict) or not body.get("callId") or not body.get("callDomain"):
        return None
    return {
        "caller": re.sub(r"\D", "", str(body.get("From") or "")),
        "call_id": str(body["callId"]),
        "call_domain": str(body["callDomain"]),
    }


def dialout_failure(to: str, error) -> str:
    """What to tell the person when Daily could not ring a number."""
    text = str(error or "")
    if "not enabled" in text.lower():  # e.g. "dial-out to PhoneNumber is not enabled for domain"
        return "our phone number cannot place calls yet: Daily has to turn on calls out for our account"
    if not re.sub(r"\D", "", to).startswith("1"):
        return (
            "our phone number can only call US and Canada numbers until Daily turns on international calls "
            f"for our account ({text or 'refused'})"
        )
    return f"the phone line refused the call ({text or 'no reason given'})"


# What Gemini Live accepts in a tool's JSON schema (google.genai.types.Schema). Tools from Composio bring
# more, such as "examples", and one unknown key makes the whole session fail to start.
SCHEMA_KEYS = {
    "type", "format", "description", "nullable", "enum", "items", "properties", "required", "title", "default",
    "example", "pattern", "minimum", "maximum", "minItems", "maxItems", "minLength", "maxLength",
    "minProperties", "maxProperties", "anyOf", "propertyOrdering",
}


def gemini_schema(schema):
    """A JSON schema with only the keys Gemini Live accepts, at every level."""
    if not isinstance(schema, dict):
        return schema
    out = {}
    for k, v in schema.items():
        if k not in SCHEMA_KEYS:
            continue
        if k == "properties" and isinstance(v, dict):
            v = {name: gemini_schema(p) for name, p in v.items()}
        elif k == "items":
            v = gemini_schema(v)
        elif k == "anyOf" and isinstance(v, list):
            v = [gemini_schema(x) for x in v]
        out[k] = v
    return out
