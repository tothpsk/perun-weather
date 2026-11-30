#!/bin/sh
# Starts Perun Weather from the copy of the package inside the Flatpak.
export PYTHONPATH="/app/share/perun-weather${PYTHONPATH:+:$PYTHONPATH}"
exec python3 -c 'import sys; from perun_weather.main import main; sys.exit(main())' "$@"
