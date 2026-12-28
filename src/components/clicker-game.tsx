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
import { Switch } from "@/components/ui/switch";
import {
  ArrowLeftRight,
  Bot,
  ChevronsUp,
  CircleAlert,
  Coins,
  Gem,
  Hexagon,
  Lock,
  MousePointerClick,
  Pickaxe,
  RotateCcw,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";

const BASE_COST = 10;
const MAX_LEVEL = 50;
const STORAGE_KEY = "clicker-game-save-v1";
const FLOAT_LIFETIME_MS = 900;
const MINE_TICK_MS = 3000;
const MINE_UNLOCK_COST = 3;
const EXCHANGE_COST = 10000;
const EXCHANGE_LABEL = "10 000";
const EMERALD_COST = 3;
const AUTO_TICK_FLOOR_MS = 4;

type SaveData = {
  score: number;
  level: number;
  clicks: number;
  diamonds: number;
  mineLevel: number;
  mineUnlocked: boolean;
  emeralds: number;
  autoLevel: number;
  autoEnabled: boolean;
};

type FloatingPoint = {
  id: number;
  x: number;
  y: number;
  text: string;
};

const EMPTY_SAVE: SaveData = {
  score: 0,
  level: 0,
  clicks: 0,
  diamonds: 0,
  mineLevel: 0,
  mineUnlocked: false,
  emeralds: 0,
  autoLevel: 0,
  autoEnabled: false,
};

function sanitizeSave(raw: unknown): SaveData | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const {
    score,
    level,
    clicks,
    pendingClicks,
    diamonds,
    mineLevel,
    mineUnlocked,
    emeralds,
    autoLevel,
    autoEnabled,
  } = raw as Record<string, unknown>;
  const toInt = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.floor(value))
      : 0;
  const safeMineLevel = Math.min(toInt(mineLevel), MAX_LEVEL);
  // В старых сохранениях покупки копились отдельно от очков — переносим
  // этот запас в очки, чтобы накопления не пропали после перехода.
  return {
    score: Math.min(
      toInt(score) + toInt(pendingClicks),
      Number.MAX_SAFE_INTEGER
    ),
    level: Math.min(toInt(level), MAX_LEVEL),
    clicks: Math.min(toInt(clicks), Number.MAX_SAFE_INTEGER),
    diamonds: Math.min(toInt(diamonds), Number.MAX_SAFE_INTEGER),
    mineLevel: safeMineLevel,
    mineUnlocked: mineUnlocked === true,
    emeralds: Math.min(toInt(emeralds), Number.MAX_SAFE_INTEGER),
    autoLevel: Math.min(toInt(autoLevel), MAX_LEVEL),
    autoEnabled: autoEnabled === true && toInt(autoLevel) > 0,
  };
}

function readSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return EMPTY_SAVE;
    }
    return sanitizeSave(JSON.parse(raw)) ?? EMPTY_SAVE;
  } catch {
    // Повреждённое сохранение не должно ломать игру — начинаем с нуля.
    return EMPTY_SAVE;
  }
}

// Кэш обязателен: getSnapshot должен возвращать стабильную ссылку между
// рендерами, иначе React зациклится на перерисовках.
let cachedSave: SaveData | null = null;
const saveListeners = new Set<() => void>();

function getSaveSnapshot(): SaveData {
  if (cachedSave === null) {
    cachedSave = readSave();
  }
  return cachedSave;
}

function getServerSaveSnapshot(): SaveData {
  return EMPTY_SAVE;
}

function writeSave(next: SaveData) {
  cachedSave = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Например, приватный режим браузера — играем без сохранения.
  }
  saveListeners.forEach((listener) => listener());
}

function subscribeToSave(callback: () => void): () => void {
  saveListeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      cachedSave = readSave();
      saveListeners.forEach((listener) => listener());
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    saveListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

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

function pluralizeRu(
  value: number,
  one: string,
  few: string,
  many: string
): string {
  const mod100 = Math.abs(value) % 100;
  const mod10 = mod100 % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return many;
  }
  if (mod10 === 1) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return few;
  }
  return many;
}

function countMaxPurchases(
  resource: number,
  startLevel: number,
  costAt: (level: number) => number
): number {
  let remaining = resource;
  let level = startLevel;
  let bought = 0;
  while (level < MAX_LEVEL) {
    const cost = costAt(level);
    if (remaining < cost) {
      break;
    }
    remaining -= cost;
    level += 1;
    bought += 1;
  }
  return bought;
}

export function ClickerGame() {
  const save = useSyncExternalStore(
    subscribeToSave,
    getSaveSnapshot,
    getServerSaveSnapshot
  );
  const {
    score,
    level,
    clicks,
    diamonds,
    mineLevel,
    mineUnlocked,
    emeralds,
    autoLevel,
    autoEnabled,
  } = save;
  const [floats, setFloats] = useState<FloatingPoint[]>([]);

  const nextFloatId = useRef(0);
  const floatTimers = useRef<Set<number>>(new Set());

  const clickPower = 2 ** level;
  const upgradeCost = BASE_COST * 2 ** level;
  const canBuy = score >= upgradeCost;
  const mineIncome = 2 ** mineLevel;
  const mineCost = 2 ** mineLevel;
  const canBuyMine = mineUnlocked && diamonds >= mineCost;
  const canUnlockMine = !mineUnlocked && diamonds >= MINE_UNLOCK_COST;
  const canExchange = score >= EXCHANGE_COST;
  const upgradeMaxCount = countMaxPurchases(
    score,
    level,
    (l) => BASE_COST * 2 ** l
  );
  const mineMaxCount = mineUnlocked
    ? countMaxPurchases(diamonds, mineLevel, (l) => 2 ** l)
    : 0;
  const autoMaxCount = countMaxPurchases(emeralds, autoLevel, (l) => 2 ** l);
  const diamondsMaxCount = Math.floor(score / EXCHANGE_COST);
  const emeraldsMaxCount = Math.floor(diamonds / EMERALD_COST);
  const autoSpeed = autoLevel > 0 ? 2 ** (autoLevel - 1) : 0;
  const autoCost = 2 ** autoLevel;
  const canBuyAuto = autoLevel < MAX_LEVEL && emeralds >= autoCost;
  const autoIntervalMs =
    autoEnabled && autoLevel > 0
      ? Math.max(AUTO_TICK_FLOOR_MS, Math.round(1000 / autoSpeed))
      : 0;

  useEffect(() => {
    const timers = floatTimers.current;
    // Читаем свежий снимок на каждом тике: шахта должна начислять очки
    // по текущему уровню, а не по состоянию на момент монтирования.
    const interval = window.setInterval(() => {
      const current = getSaveSnapshot();
      if (!current.mineUnlocked) {
        return;
      }
      writeSave({ ...current, score: current.score + 2 ** current.mineLevel });
    }, MINE_TICK_MS);
    return () => {
      window.clearInterval(interval);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Автокликер тоже читает свежий снимок: сила клика берётся текущая,
  // а интервал пересоздаётся при улучшении или переключении тумблера.
  useEffect(() => {
    if (autoIntervalMs === 0) {
      return;
    }
    const interval = window.setInterval(() => {
      const current = getSaveSnapshot();
      if (!current.autoEnabled || current.autoLevel === 0) {
        return;
      }
      const power = 2 ** current.level;
      writeSave({
        ...current,
        score: current.score + power,
        clicks: current.clicks + 1,
      });
    }, autoIntervalMs);
    return () => window.clearInterval(interval);
  }, [autoIntervalMs]);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    writeSave({
      ...save,
      score: score + clickPower,
      clicks: clicks + 1,
    });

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
    writeSave({
      ...save,
      level: Math.min(level + 1, MAX_LEVEL),
      score: score - upgradeCost,
      diamonds: diamonds + 1,
    });
  };

  const buyUpgradeMax = () => {
    const count = upgradeMaxCount;
    if (count === 0) {
      return;
    }
    const spent = BASE_COST * (2 ** (level + count) - 2 ** level);
    writeSave({
      ...save,
      level: level + count,
      score: score - spent,
      diamonds: diamonds + count,
    });
  };

  const buyMineUpgrade = () => {
    if (!canBuyMine) {
      return;
    }
    writeSave({
      ...save,
      diamonds: diamonds - mineCost,
      mineLevel: Math.min(mineLevel + 1, MAX_LEVEL),
    });
  };

  const buyMineUpgradeMax = () => {
    const count = mineMaxCount;
    if (count === 0) {
      return;
    }
    const spent = 2 ** (mineLevel + count) - 2 ** mineLevel;
    writeSave({
      ...save,
      diamonds: diamonds - spent,
      mineLevel: mineLevel + count,
    });
  };

  const unlockMine = () => {
    if (mineUnlocked || diamonds < MINE_UNLOCK_COST) {
      return;
    }
    writeSave({
      ...save,
      diamonds: diamonds - MINE_UNLOCK_COST,
      mineUnlocked: true,
    });
  };

  const exchangeScoreForDiamond = () => {
    if (score < EXCHANGE_COST) {
      return;
    }
    writeSave({
      ...save,
      score: score - EXCHANGE_COST,
      diamonds: diamonds + 1,
    });
  };

  const exchangeAllForDiamonds = () => {
    const count = Math.floor(score / EXCHANGE_COST);
    if (count === 0) {
      return;
    }
    writeSave({
      ...save,
      score: score - count * EXCHANGE_COST,
      diamonds: diamonds + count,
    });
  };

  const exchangeDiamondsForEmerald = () => {
    if (diamonds < EMERALD_COST) {
      return;
    }
    writeSave({
      ...save,
      diamonds: diamonds - EMERALD_COST,
      emeralds: emeralds + 1,
    });
  };

  const exchangeAllForEmeralds = () => {
    const count = Math.floor(diamonds / EMERALD_COST);
    if (count === 0) {
      return;
    }
    writeSave({
      ...save,
      diamonds: diamonds - count * EMERALD_COST,
      emeralds: emeralds + count,
    });
  };

  const buyAutoUpgrade = () => {
    if (!canBuyAuto) {
      return;
    }
    writeSave({
      ...save,
      emeralds: emeralds - autoCost,
      autoLevel: Math.min(autoLevel + 1, MAX_LEVEL),
      autoEnabled: autoEnabled || autoLevel === 0,
    });
  };

  const buyAutoUpgradeMax = () => {
    const count = autoMaxCount;
    if (count === 0) {
      return;
    }
    const spent = 2 ** (autoLevel + count) - 2 ** autoLevel;
    writeSave({
      ...save,
      emeralds: emeralds - spent,
      autoLevel: autoLevel + count,
      autoEnabled: autoEnabled || autoLevel === 0,
    });
  };

  const toggleAuto = (enabled: boolean) => {
    if (autoLevel === 0) {
      return;
    }
    writeSave({ ...save, autoEnabled: enabled });
  };

  const resetProgress = () => {
    writeSave(EMPTY_SAVE);
    setFloats([]);
  };

  return (
    <div className="w-full max-w-4xl space-y-6">
      <header className="space-y-2 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Кликер</h1>
        <p className="text-muted-foreground">
          Кликай по монете и копи очки. Улучшения клика и алмазы в обменнике
          покупаются за очки, шахта приносит очки каждые 3 секунды, а
          автокликер за изумруды кликает вместо тебя.
        </p>
        <p
          className="animate-shimmer bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 bg-[length:200%_auto] bg-clip-text text-sm font-semibold tracking-wide text-transparent motion-reduce:animate-none"
        >
          by zxcmaksim
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 lg:items-stretch">
        <Card className="flex flex-col md:col-span-2 lg:col-span-1">
          <CardHeader className="items-center space-y-2 text-center">
            <CardDescription>Твои очки</CardDescription>
            <div className="text-5xl font-bold tabular-nums sm:text-6xl">
              <span key={score} className="inline-block animate-score-bump">
                {formatNumber(score)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Badge variant="secondary" className="gap-1">
                <Coins className="h-3.5 w-3.5" />
                +{formatNumber(clickPower)} за клик
              </Badge>
              <Badge variant="secondary" className="gap-1">
                <Gem className="h-3.5 w-3.5" />
                {formatNumber(diamonds)}
              </Badge>
              <Badge variant="secondary" className="gap-1">
                <Hexagon className="h-3.5 w-3.5 text-emerald-500" />
                {formatNumber(emeralds)}
              </Badge>
            </div>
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

        <Card
          className={`flex flex-col transition-colors ${
            canBuy ? "" : "border-destructive/60"
          }`}
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-500" />
              Улучшение клика
              {!canBuy && (
                <Badge variant="destructive" className="ml-auto gap-1">
                  <CircleAlert className="h-3 w-3" />
                  Не хватает очков
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Каждый уровень: цена ×2, очки за клик ×2. За покупку дают
              +1 алмаз.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Куплено улучшений</span>
              <Badge variant="outline">{level}</Badge>
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Очков накоплено</span>
                <span className="font-semibold tabular-nums">
                  {formatNumber(score)} / {formatNumber(upgradeCost)}
                </span>
              </div>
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
                <MousePointerClick className="h-4 w-4" />
                {canBuy
                  ? "Улучшить клик!"
                  : `Купить за ${formatNumber(upgradeCost)} ${pluralizeRu(upgradeCost, "очко", "очка", "очков")}`}
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={buyUpgradeMax}
                disabled={upgradeMaxCount === 0}
              >
                <ChevronsUp className="h-4 w-4" />
                {upgradeMaxCount > 0
                  ? `Улучшить максимум (×${formatNumber(upgradeMaxCount)})`
                  : "Купить максимум"}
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
                    ? "Очков хватает — улучшай!"
                    : `Ещё ${formatNumber(upgradeCost - score)} ${pluralizeRu(upgradeCost - score, "очко", "очка", "очков")} до улучшения`}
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

        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Pickaxe className="h-5 w-5 text-sky-500" />
              Шахта
            </CardTitle>
            <CardDescription>
              {mineUnlocked
                ? "Приносит очки каждые 3 секунды. Улучшения — только за алмазы, каждый уровень дороже вдвое."
                : "Закрыта. Открой за 3 алмаза — и она начнёт приносить очки каждые 3 секунды."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            {mineUnlocked ? (
              <>
                <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Уровень шахты</span>
                  <Badge variant="outline">{mineLevel}</Badge>
                </div>

                <div className="space-y-1 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Доход сейчас</span>
                    <span className="font-semibold tabular-nums">
                      +{formatNumber(mineIncome)} / 3 сек
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Алмазов в запасе</span>
                    <span className="font-semibold tabular-nums">
                      {formatNumber(diamonds)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <TrendingUp className="h-4 w-4 text-emerald-500" />
                      После покупки
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{formatNumber(mineIncome * 2)} / 3 сек
                    </span>
                  </div>
                </div>

                <div className="mt-auto space-y-2">
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={buyMineUpgrade}
                    disabled={!canBuyMine}
                  >
                    <Gem className="h-4 w-4" />
                    {canBuyMine
                      ? "Улучшить шахту!"
                      : `Купить за ${formatNumber(mineCost)} ${pluralizeRu(mineCost, "алмаз", "алмаза", "алмазов")}`}
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={buyMineUpgradeMax}
                    disabled={mineMaxCount === 0}
                  >
                    <ChevronsUp className="h-4 w-4" />
                    {mineMaxCount > 0
                      ? `Улучшить максимум (×${formatNumber(mineMaxCount)})`
                      : "Купить максимум"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {canBuyMine
                      ? "Алмазов хватает — улучшай!"
                      : `Ещё ${formatNumber(mineCost - diamonds)} ${pluralizeRu(mineCost - diamonds, "алмаз", "алмаза", "алмазов")} до улучшения`}
                  </p>
                </div>
              </>
            ) : (
              <div className="mt-auto flex flex-col items-center gap-4 py-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                  <Lock className="h-6 w-6 text-muted-foreground" />
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-medium">Шахта закрыта</p>
                  <p className="text-muted-foreground">
                    Копи алмазы через улучшения клика и обменник, чтобы открыть
                    шахту.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={unlockMine}
                    disabled={!canUnlockMine}
                  >
                    <Gem className="h-4 w-4" />
                    {canUnlockMine
                      ? "Открыть шахту!"
                      : `Открыть за ${MINE_UNLOCK_COST} ${pluralizeRu(MINE_UNLOCK_COST, "алмаз", "алмаза", "алмазов")}`}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {canUnlockMine
                      ? "Алмазов хватает — открывай!"
                      : `Ещё ${formatNumber(MINE_UNLOCK_COST - diamonds)} ${pluralizeRu(MINE_UNLOCK_COST - diamonds, "алмаз", "алмаза", "алмазов")} до открытия`}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card
          className={`flex flex-col transition-colors ${
            canExchange ? "" : "border-destructive/60"
          }`}
        >
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-violet-500" />
              Обменник
              {!canExchange && (
                <Badge variant="destructive" className="ml-auto gap-1">
                  <CircleAlert className="h-3 w-3" />
                  Не хватает очков
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Меняй накопленные очки на алмазы, а алмазы — на изумруды для
              автокликера. Курс фиксированный: {EXCHANGE_LABEL} очков за 1
              алмаз и {EMERALD_COST} алмаза за 1 изумруд.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="flex items-center justify-center gap-3 rounded-lg border bg-muted/40 px-3 py-4">
              <div className="flex flex-col items-center gap-1">
                <MousePointerClick className="h-5 w-5 text-amber-500" />
                <span className="text-sm font-semibold tabular-nums">
                  {EXCHANGE_LABEL}
                </span>
                <span className="text-xs text-muted-foreground">
                  {pluralizeRu(EXCHANGE_COST, "очко", "очка", "очков")}
                </span>
              </div>
              <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
              <div className="flex flex-col items-center gap-1">
                <Gem className="h-5 w-5 text-sky-500" />
                <span className="text-sm font-semibold tabular-nums">1</span>
                <span className="text-xs text-muted-foreground">алмаз</span>
              </div>
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Очков накоплено</span>
                <span className="font-semibold tabular-nums">
                  {formatNumber(score)} / {EXCHANGE_LABEL}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Можно обменять</span>
                <span className="font-semibold tabular-nums">
                  {formatNumber(Math.floor(score / EXCHANGE_COST))}{" "}
                  {pluralizeRu(
                    Math.floor(score / EXCHANGE_COST),
                    "алмаз",
                    "алмаза",
                    "алмазов"
                  )}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <Button
                size="lg"
                className="w-full"
                onClick={exchangeScoreForDiamond}
                disabled={!canExchange}
              >
                <ArrowLeftRight className="h-4 w-4" />
                {canExchange
                  ? "Обменять на алмаз!"
                  : `Накопи ещё ${formatNumber(EXCHANGE_COST - score)} ${pluralizeRu(EXCHANGE_COST - score, "очко", "очка", "очков")}`}
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={exchangeAllForDiamonds}
                disabled={diamondsMaxCount === 0}
              >
                <ChevronsUp className="h-4 w-4" />
                {diamondsMaxCount > 0
                  ? `Обменять максимум (×${formatNumber(diamondsMaxCount)})`
                  : "Обменять максимум"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Обмен тратит очки — они же нужны для улучшений клика.
              </p>
            </div>

            <div className="h-px bg-border" aria-hidden="true" />

            <div className="flex items-center justify-center gap-3 rounded-lg border bg-muted/40 px-3 py-4">
              <div className="flex flex-col items-center gap-1">
                <Gem className="h-5 w-5 text-sky-500" />
                <span className="text-sm font-semibold tabular-nums">
                  {EMERALD_COST}
                </span>
                <span className="text-xs text-muted-foreground">
                  {pluralizeRu(EMERALD_COST, "алмаз", "алмаза", "алмазов")}
                </span>
              </div>
              <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
              <div className="flex flex-col items-center gap-1">
                <Hexagon className="h-5 w-5 text-emerald-500" />
                <span className="text-sm font-semibold tabular-nums">1</span>
                <span className="text-xs text-muted-foreground">изумруд</span>
              </div>
            </div>

            <div className="mt-auto space-y-2">
              <Button
                size="lg"
                className="w-full"
                onClick={exchangeDiamondsForEmerald}
                disabled={diamonds < EMERALD_COST}
              >
                <Hexagon className="h-4 w-4" />
                {diamonds >= EMERALD_COST
                  ? "Обменять на изумруд!"
                  : `Накопи ещё ${formatNumber(EMERALD_COST - diamonds)} ${pluralizeRu(EMERALD_COST - diamonds, "алмаз", "алмаза", "алмазов")}`}
              </Button>
              <Button
                variant="outline"
                className="w-full"
                onClick={exchangeAllForEmeralds}
                disabled={emeraldsMaxCount === 0}
              >
                <ChevronsUp className="h-4 w-4" />
                {emeraldsMaxCount > 0
                  ? `Обменять максимум (×${formatNumber(emeraldsMaxCount)})`
                  : "Обменять максимум"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Изумруды тратятся только на автокликер.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-emerald-500" />
              Автокликер
            </CardTitle>
            <CardDescription>
              {autoLevel > 0
                ? `Кликает за тебя и приносит столько же очков, сколько твой клик сейчас. Каждое улучшение удваивает скорость — сейчас ${formatNumber(autoSpeed)} ${pluralizeRu(autoSpeed, "клик", "клика", "кликов")} в секунду.`
                : "Ещё не куплен. Первый изумруд из обменника включит его, и он станет кликать за тебя."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            {autoLevel > 0 ? (
              <>
                <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                  <span className={autoEnabled ? "" : "text-muted-foreground"}>
                    {autoEnabled ? "Автокликер работает" : "Автокликер выключен"}
                  </span>
                  <Switch
                    checked={autoEnabled}
                    onCheckedChange={toggleAuto}
                    aria-label="Включить или выключить автокликер"
                  />
                </div>

                <div className="space-y-1 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Скорость</span>
                    <span className="font-semibold tabular-nums">
                      {formatNumber(autoSpeed)}{" "}
                      {pluralizeRu(autoSpeed, "клик", "клика", "кликов")}/сек
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Уровень</span>
                    <Badge variant="outline">{autoLevel}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <TrendingUp className="h-4 w-4 text-emerald-500" />
                      После покупки
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatNumber(autoSpeed * 2)}{" "}
                      {pluralizeRu(autoSpeed * 2, "клик", "клика", "кликов")}
                      /сек
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Изумрудов в запасе
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatNumber(emeralds)}
                    </span>
                  </div>
                </div>

                <div className="mt-auto space-y-2">
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={buyAutoUpgrade}
                    disabled={!canBuyAuto}
                  >
                    <Hexagon className="h-4 w-4" />
                    {canBuyAuto
                      ? "Улучшить автокликер!"
                      : `Купить за ${formatNumber(autoCost)} ${pluralizeRu(autoCost, "изумруд", "изумруда", "изумрудов")}`}
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={buyAutoUpgradeMax}
                    disabled={autoMaxCount === 0}
                  >
                    <ChevronsUp className="h-4 w-4" />
                    {autoMaxCount > 0
                      ? `Улучшить максимум (×${formatNumber(autoMaxCount)})`
                      : "Купить максимум"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {canBuyAuto
                      ? "Изумрудов хватает — улучшай!"
                      : `Ещё ${formatNumber(autoCost - emeralds)} ${pluralizeRu(autoCost - emeralds, "изумруд", "изумруда", "изумрудов")} до улучшения`}
                  </p>
                </div>
              </>
            ) : (
              <div className="mt-auto flex flex-col items-center gap-4 py-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                  <Bot className="h-6 w-6 text-muted-foreground" />
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-medium">Автокликер не куплен</p>
                  <p className="text-muted-foreground">
                    Обменяй алмазы на изумруд в обменнике — первый изумруд
                    включит автокликер.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={buyAutoUpgrade}
                    disabled={!canBuyAuto}
                  >
                    <Hexagon className="h-4 w-4" />
                    {canBuyAuto
                      ? "Купить автокликер!"
                      : `Купить за ${formatNumber(autoCost)} ${pluralizeRu(autoCost, "изумруд", "изумруда", "изумрудов")}`}
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={buyAutoUpgradeMax}
                    disabled={autoMaxCount === 0}
                  >
                    <ChevronsUp className="h-4 w-4" />
                    {autoMaxCount > 0
                      ? `Улучшить максимум (×${formatNumber(autoMaxCount)})`
                      : "Купить максимум"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {canBuyAuto
                      ? "Изумруд есть — покупай!"
                      : `Ещё ${formatNumber(autoCost - emeralds)} ${pluralizeRu(autoCost - emeralds, "изумруд", "изумруда", "изумрудов")} до покупки`}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
