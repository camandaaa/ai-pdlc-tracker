"""Live behavioral evaluation; runs only with explicit --live and a configured model."""
import argparse
import json
import sys
from pathlib import Path
from dataclasses import asdict
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app.agents import get_agent
from app.agents.base import ProjectContext
from app.artifacts import normalize
from app.config import settings
from app.llm import LLMError

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Make paid requests using backend/.env")
    parser.add_argument("--case", help="Run one case ID")
    parser.add_argument("--output", type=Path, default=ROOT / "evals/results.local.json")
    args = parser.parse_args()
    cases = json.loads((ROOT / "evals/cases.json").read_text(encoding="utf-8"))
    if args.case:
        cases = [case for case in cases if case["id"] == args.case]
        if not cases:
            parser.error("Unknown case ID")
    if not args.live:
        print(f"{len(cases)} cases ready. Use --live to call the configured model; review each answer against its rubric.")
        return
    results = []
    for case in cases:
        ctx = ProjectContext("Equipment pilot", [{"name": "Team", "role": "6 participants"}],
                             {key: normalize(key, value) for key, value in case["artifacts"].items()},
                             [], sources=case["sources"])
        agent = get_agent(case["stage"], case["substep"])
        try:
            result = asdict(agent.run(ctx, case["message"], case["mode"]))
            results.append({"id": case["id"], "rubric": case["rubric"], "result": result, "human_verdict": None})
        except LLMError as error:
            results.append({"id": case["id"], "rubric": case["rubric"], "error": str(error), "human_verdict": None})
        print(case["id"])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"model": settings.llm_model, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Saved {len(results)} results to {args.output}. No automatic semantic pass/fail is claimed.")

if __name__ == "__main__":
    main()
