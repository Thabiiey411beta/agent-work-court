"""Unit tests for the deterministic helpers in both contracts.

The genlayer module only exists inside GenVM, so a minimal stub is installed
before importing the contract files. These tests cover input validation,
score/band derivation, and verdict normalization -- the parts that must be
identical on every validator. Non-deterministic judging itself is exercised
live on Studionet by scripts/demo.mjs.
"""
import importlib.util
import json
import os
import sys
import types
import unittest


def _install_genlayer_stub():
    mod = types.ModuleType("genlayer")

    class _UserError(Exception):
        pass

    class _VM:
        UserError = _UserError

        class Return:
            def __init__(self, calldata):
                self.calldata = calldata

    class _Public:
        view = staticmethod(lambda fn: fn)
        write = staticmethod(lambda fn: fn)

    _Public.write.payable = staticmethod(lambda fn: fn)

    class _Evm:
        contract_interface = staticmethod(lambda cls: cls)

    class _Gl:
        Contract = object
        public = _Public
        vm = _VM
        evm = _Evm

    class _Generic:
        def __class_getitem__(cls, item):
            return cls

    mod.gl = _Gl
    mod.TreeMap = _Generic
    mod.DynArray = _Generic
    mod.u256 = int
    mod.Address = str
    mod.allow_storage = lambda cls: cls
    mod.__all__ = ["gl", "TreeMap", "DynArray", "u256", "Address", "allow_storage"]
    sys.modules["genlayer"] = mod
    return mod


def _load(name):
    _install_genlayer_stub()
    path = os.path.join(os.path.dirname(__file__), "..", "contracts", name)
    spec = importlib.util.spec_from_file_location(name[:-3], os.path.abspath(path))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


rubric = _load("rubric_judge.py")
court = _load("agent_work_court.py")


class TestBandsAndScores(unittest.TestCase):
    def test_bands(self):
        self.assertEqual(rubric._band(100), "full")
        self.assertEqual(rubric._band(80), "full")
        self.assertEqual(rubric._band(79), "split")
        self.assertEqual(rubric._band(40), "split")
        self.assertEqual(rubric._band(39), "refund")
        self.assertEqual(rubric._band(0), "refund")

    def test_score_derived_from_passes(self):
        verdict = rubric._normalize(
            {"results": [True, True, False], "reasoning": "ok"}, ["a", "b", "c"]
        )
        self.assertEqual(verdict["score"], 67)
        self.assertEqual(verdict["band"], "split")

    def test_all_pass_and_all_fail(self):
        self.assertEqual(
            rubric._normalize({"results": [True, True]}, ["a", "b"])["score"], 100
        )
        self.assertEqual(
            rubric._normalize({"results": ["FAIL", False]}, ["a", "b"])["score"], 0
        )

    def test_mismatched_results_rejected(self):
        with self.assertRaises(Exception):
            rubric._normalize({"results": [True]}, ["a", "b"])

    def test_bool_coercion(self):
        self.assertTrue(rubric._as_bool("PASS"))
        self.assertTrue(rubric._as_bool({"pass": True}))
        self.assertFalse(rubric._as_bool("no"))


class TestValidation(unittest.TestCase):
    def test_criteria_ok(self):
        self.assertEqual(
            rubric._parse_criteria(json.dumps(["one criterion", "two criterion"])),
            ["one criterion", "two criterion"],
        )

    def test_criteria_rejected(self):
        for bad in ["not json", "[]", json.dumps(["x"] * 11), json.dumps([42])]:
            with self.assertRaises(Exception):
                rubric._parse_criteria(bad)

    def test_url_validation(self):
        self.assertEqual(
            rubric._validate_url("https://example.com/"), "https://example.com/"
        )
        for bad in ["example.com", "ftp://example.com", "https://exa mple.com"]:
            with self.assertRaises(Exception):
                rubric._validate_url(bad)

    def test_address_validation(self):
        addr = "0x" + "ab" * 20
        self.assertEqual(court._validate_address(addr.upper().replace("X", "x")), addr)
        with self.assertRaises(Exception):
            court._validate_address("0x1234")


class TestPayoutMath(unittest.TestCase):
    """Mirror of AgentWorkCourt._settle band math."""

    @staticmethod
    def payout(amount, score):
        if score >= 80:
            return amount
        if score >= 40:
            return amount * score // 100
        return 0

    def test_bands(self):
        self.assertEqual(self.payout(1000, 100), 1000)
        self.assertEqual(self.payout(1000, 67), 670)
        self.assertEqual(self.payout(1000, 40), 400)
        self.assertEqual(self.payout(1000, 39), 0)


if __name__ == "__main__":
    unittest.main()
