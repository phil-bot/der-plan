import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.costs import split_share, balances, settle, weighted_share


def test_split_exact_with_remainder():
    s = split_share(100, [1, 2, 3])
    assert sum(s.values()) == 100 and sorted(s.values()) == [33, 33, 34]


def test_weighted_by_presence_days():
    s = weighted_share(1000, {1: 2, 2: 1, 3: 1})
    assert sum(s.values()) == 1000 and s[1] == 500


def test_balance_and_settle_sum_to_zero():
    persons = [1, 2, 3]
    cats = {1: {"participants": [1, 2, 3], "presence_mode": "none"}}
    exp = [{"category_id": 1, "payer_id": 1, "amount_cents": 3000, "incurred_on": "2026-12-30"}]
    bal = balances(persons, cats, exp)
    assert sum(bal.values()) == 0
    t = settle(bal)
    assert sum(x["amount_cents"] for x in t) == 2000
    assert all(x["to"] == 1 for x in t)


def test_presence_days_weights_balance():
    persons = [1, 2]
    cats = {1: {"participants": [1, 2], "presence_mode": "presence_days"}}
    presence = {1: {"2026-12-29", "2026-12-30", "2026-12-31"}, 2: {"2026-12-29"}}
    exp = [{"category_id": 1, "payer_id": 2, "amount_cents": 1000, "incurred_on": "2026-12-30"}]
    bal = balances(persons, cats, exp, presence)
    assert sum(bal.values()) == 0
    assert bal[1] == -750 and bal[2] == 750


def test_factor_zero_is_never_charged():
    cats = {1: {"participants": [1, 2], "presence_mode": "none"}, 2: {"participants": [2], "presence_mode": "none"}}
    exps = [{"category_id": 1, "payer_id": 1, "amount_cents": 1001},
            {"category_id": 2, "payer_id": 1, "amount_cents": 500}]
    assert balances([1, 2], cats, exps, factors={1: 1, 2: 0}) == {1: 0, 2: 0}


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
