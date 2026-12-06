import os
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from fastapi import HTTPException

import app.main as service
from app.course_library import build_course_index


class CourseLibraryPrivacyTests(unittest.TestCase):
    def test_loopback_provider_check_accepts_only_local_hosts(self):
        self.assertTrue(service._is_loopback_provider("http://127.0.0.1:11434/v1"))
        self.assertTrue(service._is_loopback_provider("http://localhost:11434/v1"))
        self.assertTrue(service._is_loopback_provider("http://[::1]:11434/v1"))
        self.assertFalse(service._is_loopback_provider("https://provider.example/v1"))
        self.assertFalse(service._is_loopback_provider("http://localhost.attacker.example/v1"))

    def test_library_request_rejects_hosted_provider_before_source_retrieval(self):
        generation_input = service.ContentGenerationInput(
            topic="Motor starter circuits",
            learning_area="electrical-machines",
            learner_level="beginner",
            source_material="Instructor-provided note for this topic.",
            include_course_library=True,
        )
        with patch.object(
            service,
            "_content_provider_settings",
            return_value=("https://provider.example/v1", "", "remote-model"),
        ), patch.object(service, "_course_library_sources") as retrieve_sources, patch.object(
            service, "urlopen"
        ) as provider_request:
            with self.assertRaises(HTTPException) as raised:
                service.generate_learning_content(generation_input)

        self.assertEqual(raised.exception.status_code, 403)
        retrieve_sources.assert_not_called()
        provider_request.assert_not_called()

    def test_api_source_notes_retain_local_file_and_section_citations(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            source_dir = root / "course"
            source_dir.mkdir()
            source_file = source_dir / "motor.html"
            source_file.write_text(
                "<h1>Motor starter circuits</h1><p>A contactor controls the circuit.</p>",
                encoding="utf-8",
            )
            index_path = root / "course.sqlite"
            build_course_index(source_dir, index_path)

            with patch.dict(os.environ, {"COURSE_REFERENCE_INDEX": str(index_path)}):
                notes = service._course_library_sources("motor starter", "electrical-machines", 2)

        self.assertEqual(len(notes), 1)
        self.assertIn("course/motor.html (page)", notes[0])
        self.assertIn("contactor controls", notes[0])


if __name__ == "__main__":
    unittest.main()
