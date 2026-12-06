"""Render the new reader screenshots using the existing Store gallery frames."""

import argparse
from pathlib import Path
import runpy


def main():
    packet = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("devices", nargs="+", choices=("iphone", "iphone-medium", "duo", "ipad", "mac"))
    parser.add_argument("--chrome", type=Path, default=Path(
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    ))
    args = parser.parse_args()
    render = runpy.run_path(str(packet.parent / "1.0.5-257" / "compose.py"))["render"]

    for device in args.devices:
        scenes = {
            "09-read-aloud": ("Listen as you read", "Follow the sentence and set your pace"),
            "10-explain": (
                ("Ask about a passage", "Follow the answer back to its source")
                if device == "mac"
                else ("Follow a sequence diagram", "See who sends each message, step by step")
            ),
        }
        medium = device == "iphone-medium"
        render(packet / "source-captures", packet / "screenshots",
               "iphone" if medium else device, args.chrome,
               scenes=scenes, template_order=1, gallery=device,
               canvas_size=(1179, 2556) if medium else None)


if __name__ == "__main__":
    main()
