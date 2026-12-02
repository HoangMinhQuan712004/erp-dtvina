"""Times a PDF conversion through an already running LibreOffice (UNO socket), to compare with a cold soffice start.

  soffice --headless --norestore --nologo --nodefault --nolockcheck \
      -env:UserInstallation=file:///tmp/erp2-uno-profile --accept="socket,host=127.0.0.1,port=2002;urp;" &
  python3 scripts/perf/uno-warm-bench.py <template> [runs]
"""
import os
import sys
import time

import uno
from com.sun.star.beans import PropertyValue


def prop(name, value):
    p = PropertyValue()
    p.Name = name
    p.Value = value
    return p


template = os.path.abspath(sys.argv[1])
runs = int(sys.argv[2]) if len(sys.argv) > 2 else 5
local = uno.getComponentContext()
resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
ctx = resolver.resolve("uno:socket,host=127.0.0.1,port=2002;urp;StarOffice.ComponentContext")
desktop = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
ext = os.path.splitext(template)[1]
filter_name = "calc_pdf_Export" if ext == ".xlsx" else "writer_pdf_Export"
for i in range(runs):
    started = time.time()
    doc = desktop.loadComponentFromURL(uno.systemPathToFileUrl(template), "_blank", 0, (prop("Hidden", True),))
    doc.storeToURL(uno.systemPathToFileUrl(f"/tmp/perf/uno-out-{i}.pdf"), (prop("FilterName", filter_name),))
    doc.close(True)
    print(f"warm conversion {i}: {round((time.time() - started) * 1000)} ms")
