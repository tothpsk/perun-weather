"""python3 -m perun_weather: GTK on Linux, Qt on Windows."""
import sys

if sys.platform.startswith("win"):
    from .main_windows import main
else:
    from .main import main

sys.exit(main())
