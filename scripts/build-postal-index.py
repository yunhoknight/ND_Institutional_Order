"""Build the read-only consumer postcode lookup from the regional pipe-delimited files."""
import argparse
import os
from pathlib import Path
import sqlite3
import tempfile


def build(source, target):
    files = sorted(source.glob("*.txt"))
    if not files:
        raise ValueError("지역별 우편번호 TXT 파일이 없습니다.")
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=target.parent, suffix=".sqlite.tmp")
    os.close(fd)
    db = sqlite3.connect(name)
    try:
        db.executescript("""
            PRAGMA journal_mode=OFF;
            PRAGMA synchronous=OFF;
            CREATE TABLE area(id INTEGER PRIMARY KEY, province TEXT, district TEXT, town TEXT, kind TEXT, name TEXT);
            CREATE TABLE point(area_id INTEGER, flag INTEGER, major INTEGER, minor INTEGER, zip TEXT);
            CREATE TABLE postcode(zip TEXT PRIMARY KEY) WITHOUT ROWID;
        """)
        codes, areas, points = set(), {}, []
        total = 0
        for file in files:
            with file.open(encoding="utf-8-sig") as stream:
                headers = stream.readline().strip().split("|")
                cols = [headers.index(k) for k in ("우편번호","시도","시군구","읍면","도로명","지하여부","건물번호본번",
                        "건물번호부번","법정동명","리명","산여부","지번본번","지번부번")]
                count = 0
                for count, line in enumerate(stream, 1):
                    row = line.rstrip("\r\n").split("|")
                    z, province, district, town, road, under, main, sub, dong, ri, hill, lot, part = (row[i].strip() for i in cols)
                    if not (len(z) == 5 and z.isascii() and z.isdigit()):
                        raise ValueError(f"{file.name}:{count+1} 우편번호 확인")
                    codes.add(z)
                    for kind, street, flag, major, minor in (("road", road, under, main, sub),("lot", ri or dong, hill, lot, part)):
                        if not street or not major:
                            continue
                        key = (province, district, town, kind, street)
                        if key not in areas:
                            areas[key] = len(areas) + 1
                            db.execute("INSERT INTO area VALUES(?,?,?,?,?,?)", (areas[key], *key))
                        points.append((areas[key], int(flag or 0), int(major), int(minor or 0), z))
                    if len(points) >= 20000:
                        db.executemany("INSERT INTO point VALUES(?,?,?,?,?)", points)
                        points.clear()
                if not count:
                    raise ValueError(f"{file.name} 주소 행 없음")
                total += count
                print(file.name, count, flush=True)
        db.executemany("INSERT INTO point VALUES(?,?,?,?,?)", points)
        db.executemany("INSERT INTO postcode VALUES(?)", ((z,) for z in codes))
        db.execute("CREATE INDEX area_name ON area(name,kind)")
        db.execute("CREATE INDEX point_address ON point(area_id,flag,major,minor,zip)")
        db.commit()
        db.close()
        os.replace(name, target)
        print(f"{len(files)} files, {total} addresses, {len(codes)} postcodes", flush=True)
    finally:
        db.close()
        Path(name).unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("--output", type=Path, default=Path(".local/postal/addresses.sqlite"))
    args = parser.parse_args()
    build(args.source, args.output)
