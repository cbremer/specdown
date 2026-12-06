"""Apply the established Store frame to the build 276 Read Aloud capture."""

from pathlib import Path
from runpy import run_path

packet = Path(__file__).resolve().parent
render = run_path(str(packet.parent / "1.0.5-257" / "compose.py"))["render"]
render(
    packet / "source-captures",
    packet / "screenshots",
    "iphone",
    Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    scenes={"09-read-aloud": ("Read along as you listen", "Follow the highlighted sentence at your own pace")},
    template_order=1,
    gallery="iphone-medium",
    canvas_size=(1179, 2556),
)
