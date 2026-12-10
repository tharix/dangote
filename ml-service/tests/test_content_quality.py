import json
import os
import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from pydantic import ValidationError

import app.main as service


SOURCE = (
    "Course note: phase imbalance causes unequal motor winding currents "
    "in three-phase motors."
)


def valid_pack():
    return {
        "title": "Understanding motor phase imbalance",
        "summary": "Phase imbalance can cause unequal currents in motor windings.",
        "source_numbers": [1],
        "objectives": [
            "Describe phase imbalance in a three-phase motor.",
            "Explain its relationship to unequal winding currents.",
        ],
        "key_concepts": [
            "Phase imbalance",
            "Motor winding currents",
            "Three-phase motor operation",
        ],
        "activities": [
            {
                "activity_mode": "conceptual",
                "title": "Explain phase imbalance",
                "purpose": "Relate phase imbalance to motor winding currents.",
                "instructions": [
                    "Read the source note about phase imbalance.",
                    "Explain why winding currents can be unequal.",
                ],
                "expected_evidence": "A source-cited explanation of unequal motor winding currents.",
                "source_numbers": [1],
            },
            {
                "activity_mode": "conceptual",
                "title": "Review a simulated motor case",
                "purpose": "Identify the phase imbalance concept in a simulator case.",
                "instructions": [
                    "Open the classroom motor simulator case.",
                    "Describe the phase imbalance shown in the case.",
                ],
                "expected_evidence": "A description connecting phase imbalance with motor currents.",
                "source_numbers": [1],
            },
        ],
        "questions": [
            {
                "question": f"Question {index}: what does phase imbalance affect?",
                "options": [
                    f"Motor winding currents, option {index}",
                    f"Lighting color, option {index}",
                    f"Room layout, option {index}",
                    f"Document format, option {index}",
                ],
                "correct_option": 0,
                "explanation": "The note links phase imbalance to unequal motor winding currents.",
                "source_numbers": [1],
            }
            for index in range(1, 5)
        ],
        "verification_notes": [
            "Check each claim and citation against the original course note."
        ],
    }


class ContentQualityTests(unittest.TestCase):
    def test_quality_gate_accepts_cited_conceptual_and_simulator_draft(self):
        pack = service.GeneratedLearningPack.model_validate(valid_pack())

        service._validate_generated_pack(pack, [SOURCE])

    def test_quality_gate_rejects_physical_electrical_activity(self):
        payload = valid_pack()
        payload["activities"][0]["instructions"][0] = (
            "Set up and connect a physical motor circuit."
        )
        pack = service.GeneratedLearningPack.model_validate(payload)

        with self.assertRaises(HTTPException) as raised:
            service._validate_generated_pack(pack, [SOURCE])

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("hands-on action", raised.exception.detail)

    def test_quality_gate_rejects_citation_without_keyword_support(self):
        pack = service.GeneratedLearningPack.model_validate(valid_pack())

        with self.assertRaises(HTTPException) as raised:
            service._validate_generated_pack(
                pack,
                ["Course note: lighting design uses lamp spacing and room dimensions."],
            )

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("keyword overlap", raised.exception.detail)

    def test_questions_must_have_textually_distinct_options(self):
        payload = valid_pack()
        payload["questions"][0]["options"][1] = payload["questions"][0]["options"][0]

        with self.assertRaises(ValidationError):
            service.GeneratedLearningPack.model_validate(payload)

    def test_activity_mode_is_required_and_only_allows_safe_modes(self):
        payload = valid_pack()
        del payload["activities"][0]["activity_mode"]
        with self.assertRaises(ValidationError):
            service.GeneratedLearningPack.model_validate(payload)

        payload["activities"][0]["activity_mode"] = "hands-on"
        with self.assertRaises(ValidationError):
            service.GeneratedLearningPack.model_validate(payload)

        payload["activities"][0]["activity_mode"] = "simulator"
        with self.assertRaises(ValidationError):
            service.GeneratedLearningPack.model_validate(payload)

    def test_endpoint_checks_provider_output_before_returning_draft(self):
        provider_response = {
            "choices": [{
                "message": {"content": json.dumps(valid_pack())}
            }]
        }
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(provider_response).encode("utf-8")
        generation_input = service.ContentGenerationInput(
            topic="Motor phase imbalance",
            learning_area="Electrical machines",
            learner_level="beginner",
            source_material=SOURCE,
        )

        with patch.object(
            service,
            "_content_provider_settings",
            return_value=("http://127.0.0.1:11434/v1", "", "qwen3:4b"),
        ), patch.object(service, "urlopen", return_value=response) as request_provider:
            result = service.generate_learning_content(generation_input)

        self.assertEqual(result["status"], "instructor_review_required")
        self.assertEqual(result["pack"]["activities"][0]["activity_mode"], "conceptual")
        payload = json.loads(request_provider.call_args.args[0].data)
        prompt = payload["messages"][0]["content"]
        self.assertIn("Never involve physical equipment.", prompt)
        self.assertIn("activity_mode", prompt)

    def test_endpoint_rejects_hands_on_provider_output(self):
        payload = valid_pack()
        payload["activities"][0]["instructions"][0] = "Measure motor current with an ammeter."
        provider_response = {
            "choices": [{
                "message": {"content": json.dumps(payload)}
            }]
        }
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(provider_response).encode("utf-8")
        generation_input = service.ContentGenerationInput(
            topic="Motor phase imbalance",
            learning_area="Electrical machines",
            learner_level="beginner",
            source_material=SOURCE,
        )

        with patch.object(
            service,
            "_content_provider_settings",
            return_value=("http://127.0.0.1:11434/v1", "", "qwen3:4b"),
        ), patch.object(service, "urlopen", return_value=response):
            with self.assertRaises(HTTPException) as raised:
                service.generate_learning_content(generation_input)

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("hands-on action", raised.exception.detail)


    def test_source_material_may_be_blank_when_using_course_library(self):
        generation_input = service.ContentGenerationInput(
            topic="Motor phase imbalance",
            learning_area="Electrical machines",
            learner_level="beginner",
            source_material="",
            include_course_library=True,
        )

        self.assertEqual(generation_input.source_material, "")

    def test_topic_and_learning_area_must_not_be_blank(self):
        with self.assertRaises(ValidationError):
            service.ContentGenerationInput(
                topic="   ",
                learning_area="Electrical machines",
                learner_level="beginner",
                source_material=SOURCE,
            )

        with self.assertRaises(ValidationError):
            service.ContentGenerationInput(
                topic="Motor phase imbalance",
                learning_area="",
                learner_level="beginner",
                source_material=SOURCE,
            )

    def test_endpoint_accepts_blank_source_notes_with_course_library(self):
        provider_response = {
            "choices": [{
                "message": {"content": json.dumps(valid_pack())}
            }]
        }
        response = MagicMock()
        response.__enter__.return_value = response
        response.read.return_value = json.dumps(provider_response).encode("utf-8")
        generation_input = service.ContentGenerationInput(
            topic="Motor phase imbalance",
            learning_area="Electrical machines",
            learner_level="beginner",
            source_material="",
            include_course_library=True,
        )

        with patch.object(
            service,
            "_content_provider_settings",
            return_value=("http://127.0.0.1:11434/v1", "", "qwen3:4b"),
        ), patch.object(service, "urlopen", return_value=response), patch.object(
            service,
            "_course_library_sources",
            return_value=[SOURCE],
        ):
            result = service.generate_learning_content(generation_input)

        self.assertEqual(result["status"], "instructor_review_required")
        self.assertEqual(result["sources"], [SOURCE])


class ContentStatusTests(unittest.TestCase):
    def test_status_reports_missing_provider_configuration_without_values(self):
        with patch.dict(os.environ, {}, clear=True):
            status = service.content_status()

        self.assertFalse(status["configured"])
        self.assertEqual(status["missing"], ["AI_API_BASE_URL", "AI_MODEL"])
        self.assertFalse(status["api_key_configured"])
        self.assertFalse(status["loopback_provider"])
        self.assertIn("not configured", status["problem"])

    def test_status_reports_configured_loopback_provider(self):
        env = {
            "AI_API_BASE_URL": "http://127.0.0.1:11434/v1",
            "AI_MODEL": "qwen3:4b",
            "AI_API_KEY": "secret-value",
        }
        with patch.dict(os.environ, env, clear=True):
            status = service.content_status()

        self.assertTrue(status["configured"])
        self.assertIsNone(status["problem"])
        self.assertEqual(status["missing"], [])
        self.assertTrue(status["api_key_configured"])
        self.assertTrue(status["loopback_provider"])
        self.assertNotIn("secret-value", json.dumps(status))
        self.assertNotIn("qwen3:4b", json.dumps(status))


if __name__ == "__main__":
    unittest.main()
