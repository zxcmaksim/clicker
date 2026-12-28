"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CloudOff, CloudRain, Settings, Snowflake } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";

type WeatherMode = "none" | "snow" | "rain";

const WEATHER_STORAGE_KEY = "clicker-game-weather-v1";
const SNOWFLAKE_COUNT = 44;
const RAINDROP_COUNT = 60;
const WEATHER_SEED = 5171;

// Детерминированный генератор: частицы одинаковы при любом рендере,
// поэтому гидратация не расходится.
function createRandom(seed: number) {
  let state = seed % 2147483647;
  if (state <= 0) {
    state += 2147483646;
  }
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

type Snowflake = {
  left: number;
  size: number;
  duration: number;
  delay: number;
  swayDuration: number;
  swayDelay: number;
};

type Raindrop = {
  left: number;
  length: number;
  duration: number;
  delay: number;
};

function buildSnowflakes(): Snowflake[] {
  const random = createRandom(WEATHER_SEED);
  return Array.from({ length: SNOWFLAKE_COUNT }, () => ({
    left: random() * 100,
    size: 2 + random() * 4,
    duration: 8 + random() * 7,
    delay: -random() * 15,
    swayDuration: 2 + random() * 2,
    swayDelay: -random() * 4,
  }));
}

function buildRaindrops(): Raindrop[] {
  const random = createRandom(WEATHER_SEED + 1);
  return Array.from({ length: RAINDROP_COUNT }, () => ({
    left: random() * 100,
    length: 14 + random() * 18,
    duration: 0.55 + random() * 0.6,
    delay: -random(),
  }));
}

function readStoredMode(): WeatherMode {
  try {
    const raw = window.localStorage.getItem(WEATHER_STORAGE_KEY);
    return raw === "snow" || raw === "rain" ? raw : "none";
  } catch {
    return "none";
  }
}

// Тот же приём, что у сейва игры: снимок кэшируется, чтобы React не зациклился
// на перерисовках, а серверный снимок всегда «без погоды» — гидратация сходится.
let cachedMode: WeatherMode | null = null;
const weatherListeners = new Set<() => void>();

function getModeSnapshot(): WeatherMode {
  if (cachedMode === null) {
    cachedMode = readStoredMode();
  }
  return cachedMode;
}

function getServerModeSnapshot(): WeatherMode {
  return "none";
}

function writeMode(next: WeatherMode) {
  cachedMode = next;
  try {
    window.localStorage.setItem(WEATHER_STORAGE_KEY, next);
  } catch {
    // Приватный режим браузера — погода просто не сохранится между визитами.
  }
  weatherListeners.forEach((listener) => listener());
}

function subscribeToMode(callback: () => void): () => void {
  weatherListeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === WEATHER_STORAGE_KEY || event.key === null) {
      cachedMode = readStoredMode();
      weatherListeners.forEach((listener) => listener());
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    weatherListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

export function Weather() {
  const mode = useSyncExternalStore(
    subscribeToMode,
    getModeSnapshot,
    getServerModeSnapshot
  );

  const snowflakes = useMemo(
    () => (mode === "snow" ? buildSnowflakes() : []),
    [mode]
  );
  const raindrops = useMemo(
    () => (mode === "rain" ? buildRaindrops() : []),
    [mode]
  );

  const changeMode = (next: string) => {
    writeMode(next === "snow" || next === "rain" ? next : "none");
  };

  return (
    <>
      {mode === "snow" && (
        <div
          key="weather-snow"
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 animate-in fade-in overflow-hidden duration-700"
        >
          <div className="absolute inset-0 hidden bg-[radial-gradient(ellipse_at_top,rgba(226,232,240,0.35),transparent_65%)] motion-reduce:block" />
          {snowflakes.map((flake, index) => (
            <span
              key={index}
              className="animate-snow-fall absolute top-0 motion-reduce:hidden"
              style={{
                left: `${flake.left}%`,
                animationDuration: `${flake.duration}s`,
                animationDelay: `${flake.delay}s`,
              }}
            >
              <span
                className="animate-snow-sway block rounded-full bg-white shadow-[0_0_6px_rgba(148,163,184,0.9)] dark:bg-slate-200/90 motion-reduce:hidden"
                style={{
                  width: flake.size,
                  height: flake.size,
                  animationDuration: `${flake.swayDuration}s`,
                  animationDelay: `${flake.swayDelay}s`,
                }}
              />
            </span>
          ))}
        </div>
      )}

      {mode === "rain" && (
        <div
          key="weather-rain"
          aria-hidden
          className="pointer-events-none fixed inset-0 z-40 animate-in fade-in overflow-hidden duration-700"
        >
          <div className="absolute inset-0 hidden bg-[radial-gradient(ellipse_at_top,rgba(56,120,180,0.18),transparent_65%)] motion-reduce:block" />
          {raindrops.map((drop, index) => (
            <span
              key={index}
              className="animate-rain-fall absolute top-0 motion-reduce:hidden"
              style={{
                left: `${drop.left}%`,
                animationDuration: `${drop.duration}s`,
                animationDelay: `${drop.delay}s`,
              }}
            >
              <span
                className="block w-0.5 rotate-[13deg] rounded-full bg-gradient-to-b from-transparent via-sky-400/60 to-sky-500 dark:via-sky-300/60 dark:to-sky-300/90"
                style={{ height: drop.length }}
              />
            </span>
          ))}
        </div>
      )}

      <div className="fixed right-4 top-4 z-50">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label="Настройки погоды"
              className="bg-background/80 shadow-sm backdrop-blur"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuLabel>Погода</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={mode} onValueChange={changeMode}>
              <DropdownMenuRadioItem value="none" className="gap-2">
                <CloudOff className="h-4 w-4" />
                Выключено
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="snow" className="gap-2">
                <Snowflake className="h-4 w-4" />
                Снег
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="rain" className="gap-2">
                <CloudRain className="h-4 w-4" />
                Дождь
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
