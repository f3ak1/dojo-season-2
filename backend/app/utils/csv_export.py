import csv
import io
from datetime import date, datetime
from typing import List, Dict, Any
from fastapi.responses import StreamingResponse


def generate_csv_response(
    data: List[Dict[str, Any]], filename: str
) -> StreamingResponse:
    """
    Generates a StreamingResponse with CSV format data, including UTF-8 BOM for Excel.
    Automatically formats dates/datetimes and serializes values safely.
    """
    output = io.StringIO()
    output.write("\ufeff")  # BOM for UTF-8 in Excel
    writer = csv.writer(output)
    if data:
        headers = list(data[0].keys())
        writer.writerow(headers)
        for row in data:
            val_list = []
            for h in headers:
                val = row[h]
                if isinstance(val, (datetime, date)):
                    val_list.append(val.isoformat())
                else:
                    val_list.append(str(val) if val is not None else "")
            writer.writerow(val_list)
    output.seek(0)

    response_headers = {
        "Content-Disposition": f'attachment; filename="{filename}_{date.today().strftime("%Y-%m-%d")}.csv"'
    }
    return StreamingResponse(
        io.BytesIO(output.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers=response_headers,
    )
