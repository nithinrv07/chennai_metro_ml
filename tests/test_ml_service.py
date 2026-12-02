"""API regression tests for ml_service.py.

Run from the repository root:  python -m unittest discover -s tests -v
Uses the saved model in models/ (no training) and writes feedback to a temporary file.
"""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

import crowd_model as cm  # noqa: E402
import ml_service as service  # noqa: E402


class MLServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(service.app)
        cls.tmp = tempfile.TemporaryDirectory()
        cls.real_feedback = cm.FEEDBACK_CSV
        cm.FEEDBACK_CSV = os.path.join(cls.tmp.name, "feedback.csv")

    @classmethod
    def tearDownClass(cls):
        cm.FEEDBACK_CSV = cls.real_feedback
        cls.tmp.cleanup()

    def predict(self, **overrides):
        body = {"station_name": "Guindy", "hour": 9, "minute": 30, "day_of_week": "Wednesday", **overrides}
        return self.client.post("/api/ml/predict", json=body)

    def test_health_reports_model_and_metrics(self):
        data = self.client.get("/api/ml/health").json()
        self.assertTrue(data["model_loaded"])
        self.assertEqual(data["supported_stations_count"], 41)
        self.assertGreater(data["accuracy_score"], data["peak_rule_accuracy"])
        self.assertGreater(data["macro_f1_score"], data["baseline_macro_f1"])

    def test_prediction_is_valid_and_depends_on_time(self):
        rush, midday = self.predict().json(), self.predict(hour=14).json()
        for data in (rush, midday):
            self.assertEqual(data["service_status"], "Open")
            self.assertAlmostEqual(sum(data["probabilities"].values()), 1, places=3)
            self.assertIn(data["crowd_level"], cm.CLASSES)
        self.assertTrue(rush["is_peak_hour"])
        self.assertFalse(midday["is_peak_hour"])
        self.assertGreater(rush["expected_platform_load_pct"], midday["expected_platform_load_pct"])

    def test_every_station_resolves_by_name(self):
        for sid, station in cm.STATIONS.items():
            response = self.predict(station_name=station["name"])
            self.assertEqual(response.status_code, 200, station["name"])
            self.assertEqual(response.json()["station_id"], sid)

    def test_closed_hours_are_not_errors(self):
        for hour in (0, 4, 23):
            data = self.predict(hour=hour).json()
            self.assertEqual(data["service_status"], "Closed")
            self.assertNotIn("crowd_level", data)

    def test_invalid_input_is_rejected(self):
        self.assertEqual(self.predict(station_name="Nowhere").status_code, 400)
        self.assertEqual(self.predict(station_name="").status_code, 400)
        self.assertEqual(self.predict(day_of_week="Funday").status_code, 400)
        self.assertEqual(self.predict(hour=24).status_code, 422)
        self.assertEqual(self.predict(minute=60).status_code, 422)

    def test_crowd_dna_covers_the_service_day(self):
        data = self.client.get("/api/ml/crowd-dna", params={"station_name": "Guindy", "day_name": "Monday"}).json()
        self.assertEqual(len(data["points"]), len(cm.SNAPSHOT_SLOTS))
        self.assertNotEqual(data["busiest_slot"], data["quietest_slot"])

    def test_feedback_is_validated_and_stored(self):
        ok = {"station_name": "Guindy", "actualCrowd": "High", "tripLocalTime": "2026-12-02T09:30:00"}
        self.assertEqual(self.client.post("/api/ml/feedback", json=ok).status_code, 200)
        self.assertEqual(self.client.post("/api/ml/feedback", json={**ok, "actualCrowd": "Packed"}).status_code, 400)
        self.assertEqual(self.client.post("/api/ml/feedback", json={**ok, "tripLocalTime": "10:45 AM:00"}).status_code, 400)
        self.assertEqual(self.client.post("/api/ml/feedback", json={**ok, "station_name": "Nowhere"}).status_code, 400)
        with open(cm.FEEDBACK_CSV, encoding="utf-8") as f:
            self.assertEqual(len(f.read().strip().splitlines()), 2)  # header + the one valid report


if __name__ == "__main__":
    unittest.main()
