"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Coins,
  MousePointerClick,
  RotateCcw,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";

const BASE_COST = 10;
const MAX_LEVEL = 50;
const STORAGE_KEY = "clicker-game-save-v1";
const FLOAT_LIFETIME_MS = 900;

type SaveData = {
  score: number;
  level: number;
  clicks: number;
};

type FloatingPoint = {
  id: number;
  x: number;
  y: number;
  text: string;
};

function formatNumber(value: number): string {
  const units = ["", "K", "M", "B", "T", "Qa"];
  let unitIndex = 0;
  let scaled = value;
  while (scaled >= 1000 && unitIndex < units.length - 1) {
    scaled /= 1000;
    unitIndex += 1;
  }
  if (unitIndex === 0) {
    return String(Math.floor(scaled));
  }
  const digits = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
  return `${scaled.toFixed(digits)}${units[unitIndex]}`;
}

function sanitizeSave(raw: unknown): SaveData | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const { score, level, clicks } = raw as Record<string, unknown>;
  const toInt = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.floor(value))
      : null;
  const safeScore = toInt(score);
  const safeLevel = toInt(level);
  const safeClicks = toInt(clicks);
  if (safeScore === null || safeLevel === null || safeClicks === null) {
    return null;
  }
  return {
    score: Math.min(safeScore, Number.MAX_SAFE_INTEGER),
    level: Math.min(safeLevel, MAX_LEVEL),
    clicks: safeClicks,
  };
}

export function ClickerGame() {
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(0);
  const [clicks, setClicks] = useState(0);
  const [floats, setFloats] = useState<FloatingPoint[]>([]);
  const [loaded, setLoaded] = useState(false);

  const nextFloatId = useRef(0);
  const floatTimers = useRef<Set<number>>(new Set());

  const clickPower = 2 ** level;
  const upgradeCost = BASE_COST * 2 ** level;
  const canBuy = score >= upgradeCost;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const save = sanitizeSave(JSON.parse(raw));
        if (save) {
          setScore(save.score);
          setLevel(save.level);
          setClicks(save.clicks);
        }
      }
    } catch {
      // Повреждённое сохранение не должно ломать игру — начинаем с нуля.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) {
      return;
    }
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ score, level, clicks } satisfies SaveData)
      );
    } catch {
      // Например, приватный режим браузера — играем без сохранения.
    }
  }, [score, level, clicks, loaded]);

  useEffect(() => {
    const timers = floatTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    setScore((current) => current + clickPower);
    setClicks((current) => current + 1);

    const rect = event.currentTarget.getBoundingClientRect();
    const hasPointer = !(event.clientX === 0 && event.clientY === 0);
    const x = hasPointer ? ((event.clientX - rect.left) / rect.width) * 100 : 50;
    const y = hasPointer ? ((event.clientY - rect.top) / rect.height) * 100 : 50;

    const id = nextFloatId.current++;
    setFloats((current) => [
      ...current.slice(-14),
      { id, x, y, text: `+${formatNumber(clickPower)}` },
    ]);
    const timer = window.setTimeout(() => {
      setFloats((current) => current.filter((item) => item.id !== id));
      floatTimers.current.delete(timer);
    }, FLOAT_LIFETIME_MS);
    floatTimers.current.add(timer);
  };

  const buyUpgrade = () => {
    if (!canBuy) {
      return;
    }
    setScore((current) => current - upgradeCost);
    setLevel((current) => Math.min(current + 1, MAX_LEVEL));
  };

  const resetProgress = () => {
    setScore(0);
    setLevel(0);
    setClicks(0);
    setFloats([]);
  };

  return (
    <div className="w-full max-w-4xl space-y-6">
      <header className="space-y-2 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Кликер</h1>
        <p className="text-muted-foreground">
          Кликай по монете и копи очки. Каждое улучшение удваивает очки за клик,
          но и стоит вдвое дороже предыдущего.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-[1fr_22rem] md:items-stretch">
        <Card className="flex flex-col">
          <CardHeader className="items-center space-y-2 text-center">
            <CardDescription>Твои очки</CardDescription>
            <div className="text-5xl font-bold tabular-nums sm:text-6xl">
              <span key={score} className="inline-block animate-score-bump">
                {formatNumber(score)}
              </span>
            </div>
            <Badge variant="secondary" className="gap-1">
              <Coins className="h-3.5 w-3.5" />
              +{formatNumber(clickPower)} за клик
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col items-center justify-center gap-4">
            <div className="relative">
              <button
                type="button"
                onClick={handleClick}
                aria-label="Кликнуть и получить очки"
                className="flex h-40 w-40 select-none items-center justify-center rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 text-white shadow-xl outline-none transition-transform duration-100 hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 sm:h-48 sm:w-48"
              >
                <span className="flex flex-col items-center gap-1">
                  <Coins className="h-12 w-12 drop-shadow" />
                  <span className="text-lg font-bold drop-shadow">Клик!</span>
                </span>
              </button>
              {floats.map((float) => (
                <span
                  key={float.id}
                  className="animate-float-up pointer-events-none absolute z-10 text-lg font-bold text-orange-600 drop-shadow"
                  style={{ left: `${float.x}%`, top: `${float.y}%` }}
                >
                  {float.text}
                </span>
              ))}
            </div>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <MousePointerClick className="h-4 w-4" />
              Всего кликов: {formatNumber(clicks)}
            </p>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-500" />
              Улучшение клика
            </CardTitle>
            <CardDescription>
              Каждый уровень: очки за клик ×2, цена следующего ×2.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Куплено улучшений</span>
              <Badge variant="outline">{level}</Badge>
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Сейчас за клик</span>
                <span className="font-semibold tabular-nums">
                  +{formatNumber(clickPower)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <TrendingUp className="h-4 w-4 text-emerald-500" />
                  После покупки
                </span>
                <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  +{formatNumber(clickPower * 2)}
                </span>
              </div>
            </div>

            <div className="mt-auto space-y-2">
              <Button
                size="lg"
                className="w-full"
                onClick={buyUpgrade}
                disabled={!canBuy}
              >
                <Coins className="h-4 w-4" />
                Купить за {formatNumber(upgradeCost)}
              </Button>
              <div className="space-y-1">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-[width] duration-200"
                    style={{
                      width: `${Math.min(100, (score / upgradeCost) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {canBuy
                    ? "Хватает на улучшение!"
                    : `Ещё ${formatNumber(upgradeCost - score)} очков до улучшения`}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-muted-foreground"
                onClick={resetProgress}
              >
                <RotateCcw className="h-4 w-4" />
                Сбросить прогресс
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
