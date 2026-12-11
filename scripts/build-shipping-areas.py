"""Build the consumer shipping-area lookup from a policy export and the postal address files."""
import argparse
import csv
import gzip
from collections import defaultdict
from pathlib import Path


ALIASES = {"인천광역시": "인천", "충청남도": "충남", "경상남도": "경남", "경상북도": "경북",
           "전라남도": "전남", "전남광주통합특별시": "전남", "제주특별자치도": "제주"}


def read_rules(path):
    raw = path.read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp949")
    rules = {}
    for row in csv.DictReader(text.splitlines()):
        if row["IS_ACTIVATED"] != "Y" or row["IS_DELETED"] != "N":
            continue
        province, district, town, village = (row[k].strip() for k in ("SIDO", "GUGUN", "DONG", "RI"))
        key = (ALIASES.get(province, province), district, town.replace("\\N", ""), village.replace("\\N", ""))
        kind = row["AREA_TYPE"]
        if kind not in ("JEJU", "REMOTE") or rules.setdefault(key, kind) != kind:
            raise ValueError(f"지역 유형 확인 필요: {key}")
    if not rules:
        raise ValueError("활성 지역 정책이 없습니다")
    return rules


def build(policy, source, output):
    rules = read_rules(policy)
    by_district = defaultdict(list)
    for (province, district, town, village), kind in rules.items():
        by_district[district].append((province, town, village, kind))
    zips = defaultdict(set)
    addresses = {}
    files = sorted(source.glob("*.txt"))
    if not files:
        raise ValueError("우편번호 원본 파일이 없습니다")
    # Most postcodes have one area type. Only mixed postcodes need individual address keys.
    for pass_number in (1, 2):
        for file in files:
            with file.open(encoding="utf-8-sig") as stream:
                header = stream.readline().strip().split("|")
                cols = [header.index(k) for k in ("우편번호", "시도", "시군구", "읍면", "법정동명", "리명",
                        "도로명", "지하여부", "건물번호본번", "건물번호부번", "산여부", "지번본번", "지번부번")]
                for line in stream:
                    values = line.rstrip("\r\n").split("|")
                    zip_code = values[cols[0]]
                    if pass_number == 2 and len(zips[zip_code]) == 1:
                        continue
                    province, district, town, dong, ri = (values[i] for i in cols[1:6])
                    province = ALIASES.get(province, province)
                    kinds = set()
                    other_province = False
                    for p, t, v, kind in by_district.get(district, ()):
                        if (not t or t in (town, dong)) and (not v or v == ri):
                            if p == province:
                                kinds.add(kind)
                            else:
                                other_province = True
                    kind = next(iter(kinds)) if len(kinds) == 1 else (
                        "UNKNOWN" if kinds or other_province else "REGULAR")
                    if pass_number == 1:
                        zips[zip_code].add(kind)
                    else:
                        road, under, main, sub, hill, lot, part = (values[i] for i in cols[6:])
                        for street, flag, major, minor in ((road, under, main, sub), (ri or dong, hill, lot, part)):
                            if street and major:
                                key = (zip_code, street, str(int(flag or 0)), str(int(major)), str(int(minor or 0)))
                                if addresses.setdefault(key, kind) != kind:
                                    addresses[key] = "UNKNOWN"
    with gzip.open(output, "wt", encoding="utf-8", newline="\n") as dest:
        for z, kinds in sorted(zips.items()):
            print(z, next(iter(kinds)) if len(kinds) == 1 else "MIXED", sep="\t", file=dest)
        for key, kind in sorted(addresses.items()):
            print(*key, kind, sep="\t", file=dest)
    print(f"{len(rules)} unique area rules, {len(zips)} postcodes, {len(addresses)} mixed-postcode addresses")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("policy", "source", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    build(args.policy, args.source, args.output)
