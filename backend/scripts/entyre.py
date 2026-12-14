"""Generate ENTYRE's portable inputs and instant baseline rankings from V7."""

import json
from pathlib import Path

from mcda_api.projects import evaluate_project, project_from_upload
from mcda_api.routes import Upload
from mcda_core.io import read_legacy_workbook

ROOT = Path(__file__).resolve().parents[2]


def generate():
    scenarios = {}
    for region in ("G", "L"):
        for scenario in ("Equal", "Hier", "Econ", "Enviro", "Tech"):
            key = f"{scenario}_{region}"
            path = ROOT / "data/legacy" / f"MCDA ELT V7_{key}_Top1.xlsx"
            workbook = read_legacy_workbook(path)
            _, project = project_from_upload(Upload(path.name, workbook.problem, workbook))
            result = evaluate_project(project).results[0]
            ranking = sorted(result.alternatives, key=lambda a: a.rank)
            if [a.name for a in ranking] != list(workbook.reference_order):
                raise ValueError(f"{key} differs from Excel")
            scenarios[key] = {
                "project": project.model_dump(mode="json"),
                "ranking": [a.model_dump(exclude={"contributions"}) for a in ranking],
            }
    output = ROOT / "frontend/entyre/scenarios.json"
    output.write_text(json.dumps(scenarios, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    generate()
