"""Offline checks of the Daily phone decisions: python -m unittest test_phone (in voice/agent)."""

import unittest

from daily_setup import dialin_request, dialin_secret
from phone import dialin_call, dialout_failure, gemini_schema, phone_line


class PhoneLine(unittest.TestCase):
    def test_nothing_set_means_no_line(self):
        self.assertIsNone(phone_line({}))
        self.assertIsNone(phone_line({"CALL_VIA": "daily"}))

    def test_sip_only_stays_sip(self):
        self.assertEqual(phone_line({"SIP_USER": "1"}), "sip")
        self.assertEqual(phone_line({"SIP_USER": "1", "CALL_VIA": "daily"}), "sip")

    def test_daily_only(self):
        self.assertEqual(phone_line({"DAILY_API_KEY": "k"}), "daily")

    def test_both_prefers_sip_unless_asked(self):
        both = {"DAILY_API_KEY": "k", "SIP_USER": "1"}
        self.assertEqual(phone_line(both), "sip")
        self.assertEqual(phone_line({**both, "CALL_VIA": "Daily "}), "daily")
        self.assertEqual(phone_line({**both, "CALL_VIA": "sip"}), "sip")

    def test_non_us_numbers_use_sip_even_when_daily_is_asked(self):
        both = {"DAILY_API_KEY": "k", "SIP_USER": "1", "CALL_VIA": "daily"}
        self.assertEqual(phone_line(both, "+36201234567"), "sip")
        self.assertEqual(phone_line(both, "12095550100"), "daily")
        self.assertEqual(phone_line({"DAILY_API_KEY": "k"}, "+36201234567"), "daily")  # no SIP: Daily tries, and reports a refusal


class DialinWebhook(unittest.TestCase):
    def test_real_call(self):
        body = {"From": "+36 20 123 4567", "To": "+12095932469", "callId": "a7bf", "callDomain": "9c97", "sipHeaders": {}}
        self.assertEqual(dialin_call(body), {"caller": "36201234567", "call_id": "a7bf", "call_domain": "9c97"})

    def test_config_test_request_is_not_a_call(self):
        self.assertIsNone(dialin_call({"test": "test"}))
        self.assertIsNone(dialin_call({"From": "+1", "callId": "x"}))
        self.assertIsNone(dialin_call([]))

    def test_sip_caller_without_number(self):
        self.assertEqual(dialin_call({"callId": "a", "callDomain": "b"})["caller"], "")


class DialoutFailure(unittest.TestCase):
    def test_international_is_explained(self):
        self.assertIn("only call US and Canada", dialout_failure("36201234567", "dialout not allowed"))

    def test_dialout_not_enabled_at_all(self):
        err = 'Dialout(Properties(CallClientError("dial-out to PhoneNumber is not enabled for domain. Contact support")))'
        self.assertIn("cannot place calls yet", dialout_failure("12025550123", err))
        self.assertIn("cannot place calls yet", dialout_failure("36201234567", err))

    def test_us_number_gives_the_reason(self):
        msg = dialout_failure("12025550123", {"errorMsg": "busy"})
        self.assertNotIn("US and Canada", msg)
        self.assertIn("busy", msg)


class GeminiSchema(unittest.TestCase):
    def test_drops_what_gemini_rejects_at_every_level(self):
        props = {
            "cc": {"type": "array", "examples": [["a@b"]], "items": {"type": "string", "examples": ["x"], "format": "email"}},
            "is_html": {"type": "boolean", "default": False, "examples": [True]},
            "to": {"anyOf": [{"type": "string", "x-extra": 1}, {"type": "null"}], "description": "who"},
            "examples": {"type": "string"},  # a property may be called "examples"
        }
        self.assertEqual(gemini_schema({"properties": props})["properties"], {
            "cc": {"type": "array", "items": {"type": "string", "format": "email"}},
            "is_html": {"type": "boolean", "default": False},
            "to": {"anyOf": [{"type": "string"}, {"type": "null"}], "description": "who"},
            "examples": {"type": "string"},
        })


class Setup(unittest.TestCase):
    def test_secret_matches_the_server(self):
        # voice/test/daily.test.ts checks the server side derives a 32-byte key the same way
        self.assertEqual(dialin_secret("test-key"), "oj0YGxOJC2YGvI9j4vJLfTidZ2y7v3iJI5gdYpPn96k=")  # same value pinned in voice/test/daily.test.ts
        self.assertEqual(len(__import__("base64").b64decode(dialin_secret("k"))), 32)

    def test_dialin_updates_our_numbers_config_or_creates_one(self):
        configs = [
            {"id": "other", "type": "pinless_dialin", "config": {"phone_number": "+1555"}},
            {"id": "ours", "type": "pinless_dialin", "config": {"phone_number": "+1209", "room_creation_api": "https://old"}},
        ]
        method, path, body = dialin_request(configs, "+1209", "https://new/daily/dialin", "s")
        self.assertEqual((method, path), ("PUT", "/domain-dialin-config/ours"))
        self.assertEqual(body, {"phone_number": "+1209", "room_creation_api": "https://new/daily/dialin", "name_prefix": "pariti", "hmac": "s"})
        self.assertEqual(dialin_request(configs[:1], "+1209", "https://x", "s")[:2], ("POST", "/domain-dialin-config"))


if __name__ == "__main__":
    unittest.main()
