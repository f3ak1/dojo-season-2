from typing import List, Optional
from app.models.portfolio import Account


def map_account_name_to_id(
    account_type_raw: str, accounts: List[Account]
) -> Optional[int]:
    """
    Map account type raw string to account id based on existing accounts list.
    """
    clean_name = account_type_raw.strip().lower()
    if not clean_name:
        return None
    acc_map = {}
    for a in accounts:
        acc_map[a.name.lower()] = a.id
        if "特定" in a.name:
            acc_map["特定"] = a.id
            acc_map["specific"] = a.id
        if "nisa" in a.name.lower():
            acc_map["nisa"] = a.id
        if "一般" in a.name:
            acc_map["一般"] = a.id
            acc_map["general"] = a.id

    account_id = acc_map.get(clean_name)
    if not account_id:
        for a in accounts:
            if clean_name in a.name.lower() or a.name.lower() in clean_name:
                account_id = a.id
                break
    return account_id
