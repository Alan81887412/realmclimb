"""人工幾何回歸案例，不需要瀏覽器與模型。"""

import unittest

import numpy as np
from scipy.spatial import ConvexHull

from geometry import rays, scan, volume
from report import classify
from flicker import candidates, inspect, viewpoint


def box(x=0, y=0, z=0, key=1, mat=1):
    p = np.indices((2, 2, 2)).reshape(3, 8).T + [float(x), y, z]
    hull = ConvexHull(p)
    ix = hull.simplices.copy()
    for face, normal in zip(ix, hull.equations):
        a, b, c = p[face]
        if np.cross(b - a, c - a) @ normal[:3] < 0:
            face[:] = face[::-1]
    return dict(
        x=x,
        y=y,
        key=str(key),
        p=p,
        ix=ix,
        lo=p.min(0),
        hi=p.max(0),
        root=key,
        id=key,
        table="測試",
        side=0,
        mat=mat,
        lod=None,
        m=np.eye(4).ravel(),
    )


def floor(pts):
    return np.tile([0, -99], (len(pts), 1))


def run(*items, heights=floor):
    return [f["kind"] for f in scan(items, heights)[2]]


class Tests(unittest.TestCase):
    def test_support(self):
        self.assertNotIn("float", run(box(z=0.15)))
        self.assertIn("float", run(box(z=0.151)))
        self.assertNotIn("float", run(box(z=1.1), box(key=2)))
        self.assertNotIn("float", run(box(z=2), heights=lambda pts: floor(pts) + [0, 101]))
        # 點在外框內，卻不在斜邊內，不可當成支撐。
        t = np.array([[[0, 0, 1], [1, 0, 1], [0, 1, 1]]])
        self.assertEqual(len(next(rays(t, np.array([[0.8, 0.8]])))), 0)

    def test_buried(self):
        self.assertIn("buried", run(box(z=-0.61)))
        self.assertNotIn("buried", run(box(z=-0.6)))

    def test_overlap(self):
        self.assertAlmostEqual(volume(box(), box(x=0.5))[0], 0.5)
        self.assertIn("embed", run(box(), box(x=0.5, key=2)))
        self.assertNotIn("embed", run(box(), box(x=0.5, key=2, mat=2)))
        self.assertNotIn("embed", run(box(), box(x=1, key=2)))

    def test_plane(self):
        a = box()
        self.assertTrue(list(candidates(a, box(0.2, 0.2, 0.009))))
        self.assertFalse(list(candidates(a, box(0.2, 0.2, 0.011))))
        self.assertFalse(list(candidates(a, box(x=1))))
        self.assertFalse(list(candidates(a, a)))

    def test_allow(self):
        rows = [
            dict(pos=[x, 0, 1], key="甲", kind="float", level=level)
            for x, level in [(1, 1), (2, 3), (3, 2)]
        ]
        rule = dict(key="甲", kind="float", center=[0, 0], radius=1, reason="刻意架高")
        self.assertEqual([f["level"] for f in classify(rows, [rule])], [2, 3, 1])
        self.assertNotIn("allow", classify(rows, [])[0])
        with self.assertRaises(ValueError):
            classify(rows, [dict(rule, reason="")])

    def test_visible(self):
        a, b = box(), box(0.2, 0.2, 0.005, key=2)
        self.assertTrue(inspect([a, b], [(0, 1)], floor))
        self.assertFalse(inspect([a, b, box(z=1.1, key=3)], [(0, 1)], floor))
        a.update(x=0, y=0, lod=[35, 110])
        self.assertIsNone(viewpoint(a, b, np.zeros(3), np.array([0, 0, 1])))


if __name__ == "__main__":
    unittest.main()
