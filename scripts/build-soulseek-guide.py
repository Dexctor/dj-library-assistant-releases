"""Generate the optional Soulseek setup guide using the existing free PDF renderer."""
from pathlib import Path
import importlib.util

root=Path(__file__).resolve().parent.parent
spec=importlib.util.spec_from_file_location('dj_guide_builder',root/'scripts/build-user-guide.py')
builder=importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
builder.SOURCE=root/'docs/SOULSEEK.md'
builder.OUTPUT=root/'docs/DJ Library Assistant - Guide Soulseek.pdf'
builder.VERSION='0.4.1'
builder.build()
