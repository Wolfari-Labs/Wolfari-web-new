"""Offline contract test. Requires Python 3, PyYAML and Bash. No GitHub credentials."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest

import yaml


path = Path(__file__).resolve().parents[1] / ".github/workflows/request-paired-package.yml"
workflow = yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
job = workflow["jobs"]["request"]
validate, mint, dispatch = job["steps"]
sha = "a1" * 20
repo = "Wolfari-Labs/Wolfari-web-new"
run = "github.event.workflow_run."


def eligible(changes):
    # Model only this job's conjunction of string comparisons, without eval.
    fixture = {
        "vars.PAIRED_PACKAGE_ENABLED": "true",
        "github.repository": repo,
        "github.ref": "refs/heads/main",
        "github.sha": sha,
        "github.event.workflow.path": ".github/workflows/ci.yml",
        run + "event": "push",
        run + "conclusion": "success",
        run + "head_repository.full_name": repo,
        run + "head_branch": "main",
        run + "head_sha": sha,
        **changes,
    }
    for clause in job["if"].split(" && "):
        left, right = clause.split(" == ")
        expected = right.strip("'") if right.startswith("'") else fixture[right]
        if fixture[left].lower() != expected.lower():
            return False
    return True


class PairedRequest(unittest.TestCase):
    def test_trigger(self):
        self.assertEqual(workflow["on"], {"workflow_run": {
            "workflows": ["CI"], "types": ["completed"], "branches": ["main"],
        }})
        self.assertTrue(eligible({}))
        for key, value in [
            ("vars.PAIRED_PACKAGE_ENABLED", ""),
            ("vars.PAIRED_PACKAGE_ENABLED", "false"),
            ("github.repository", "fork/web"),
            ("github.ref", "refs/heads/dev"),
            ("github.event.workflow.path", ".github/workflows/other.yml"),
            (run + "event", "pull_request"),
            (run + "event", "workflow_dispatch"),
            (run + "conclusion", "failure"),
            (run + "conclusion", "cancelled"),
            (run + "head_repository.full_name", "fork/web"),
            (run + "head_branch", "dev"),
            (run + "head_sha", "b" * 40),
        ]:
            with self.subTest(key=key, value=value):
                self.assertFalse(eligible({key: value}))

    def test_token_scope(self):
        self.assertEqual(workflow["permissions"], {})
        self.assertEqual(job["environment"], "paired-package")
        self.assertRegex(mint["uses"], r"^actions/create-github-app-token@[a-f0-9]{40}$")
        self.assertEqual(mint["with"], {
            "owner": "Wolfari-Labs", "repositories": "Wolfari-backend",
            "permission-actions": "write",
            "client-id": "${{ vars.PAIRED_PACKAGE_CLIENT_ID }}",
            "private-key": "${{ secrets.PAIRED_PACKAGE_PRIVATE_KEY }}",
        })
        self.assertEqual(dispatch["env"], {"GH_TOKEN": "${{ steps.app.outputs.token }}"})
        self.assertEqual(job["env"], {"WEB_SHA": "${{ github.event.workflow_run.head_sha }}"})

    def test_dispatch(self):
        bash = Path(shutil.which("git")).parents[1] / "bin/bash.exe" if os.name == "nt" else "bash"
        # Only shell builtins are available. Mock gh prints its arguments and stdin.
        mock = 'PATH=/nonexistent\ngh() { echo "$*"; while read -r line; do echo "$line"; done; }\n'
        script = mock + validate["run"] + "\n" + dispatch["run"]
        for value in [sha, "", "abc", "g" * 40, sha + "0", sha + '\",\"deploy\":true']:
            result = subprocess.run(
                [bash, "--noprofile", "--norc", "-euc", script],
                env={"WEB_SHA": value}, capture_output=True, text=True,
            )
            if value != sha:
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, "")
                continue
            self.assertEqual(result.returncode, 0, result.stderr)
            args, body = result.stdout.splitlines()
            self.assertEqual(args, "api --method POST repos/Wolfari-Labs/Wolfari-backend/"
                             "actions/workflows/paired-release.yml/dispatches --input -")
            self.assertEqual(json.loads(body), {
                "ref": "main", "inputs": {"deploy": False, "web_sha": sha, "rebuild": False},
            })


if __name__ == "__main__":
    unittest.main()
