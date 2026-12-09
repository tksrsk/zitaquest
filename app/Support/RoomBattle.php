<?php

namespace App\Support;

class RoomBattle
{
    private const FLIGHT_MS = 1200;
    public static function start(array $players, int $now, int $attempt = 1): array
    {
        return [
            'attempt' => $attempt, 'hp' => 6, 'players' => array_fill_keys($players, 3),
            'target' => null, 'turn' => 0, 'nextAt' => $now + 2300,
            'last' => null, 'actor' => null, 'event' => 'start', 'status' => 'active',
            'shots' => [], 'visibleAt' => [], 'shieldHp' => 3, 'shieldReturnsAt' => null,
            'chargeHits' => 0, 'chargeRequired' => min(15, count($players) * 5),
        ];
    }

    public static function tick(array $battle, int $now): array
    {
        if ($battle['status'] !== 'active') {
            return $battle;
        }

        if (($battle['shieldReturnsAt'] ?? PHP_INT_MAX) <= $now) {
            $battle['shieldHp'] = 3;
            $battle['shieldReturnsAt'] = null;
            $battle['last'] = null;
        }

        $players = array_keys($battle['players']);
        $visible = array_filter($players, fn ($player) => ($battle['visibleAt'][$player] ?? -INF) > $now - 2500);
        $target = $battle['target'];
        $fired = $battle['fired'] ?? false;
        $retarget = ! $fired && $target !== null && ! in_array($target, $visible, true);
        if (! $retarget && $now < $battle['nextAt']) {
            return $battle;
        }
        if ($retarget || $target === null) {
            if (! $visible) {
                if ($retarget) {
                    $battle['target'] = null;
                    $battle['event'] = 'idle';
                    $battle['actor'] = null;
                    $battle['chargeHits'] = 0;
                    $battle['nextAt'] = $now;
                }
                return $battle;
            }
            for ($i = 0; $i < count($players); $i++) {
                $next = $players[$battle['turn']++ % count($players)];
                if (in_array($next, $visible, true)) {
                    $battle['target'] = $next;
                    break;
                }
            }
            $battle['event'] = 'aim';
            $battle['chargeHits'] = $retarget ? ($battle['chargeHits'] ?? 0) : 0;
            $battle['chargeRequired'] = min(15, count($players) * 5);
            $battle['actor'] = $battle['target'];
            $battle['nextAt'] = $retarget ? max($battle['nextAt'], $now + 600) : $now + 1500;
        } elseif (! $fired) {
            $battle['fired'] = true;
            $battle['actor'] = $target;
            $battle['event'] = 'fire';
            $battle['nextAt'] = $now + self::FLIGHT_MS;
        } else {
            $battle['fired'] = false;
            $battle['target'] = null;
            $battle['actor'] = $target;
            $battle['event'] = 'hurt';
            $battle['nextAt'] = $now + 1500;
            if (--$battle['players'][$target] === 0) {
                $battle['status'] = 'lost';
            }
        }
        return $battle;
    }

    public static function reportVisibility(array $battle, int $player, bool $visible, int $now): array
    {
        if (array_key_exists($player, $battle['players'])) {
            if ($visible && $now - ($battle['visibleAt'][$player] ?? -INF) >= 700) {
                $battle['visibleAt'][$player] = $now;
            } elseif (! $visible) {
                unset($battle['visibleAt'][$player]);
            }
        }
        return $battle;
    }

    public static function dodge(array $battle, int $player, int $deadline, float $angle, int $now): array
    {
        if ($battle['status'] !== 'active' || ! ($battle['fired'] ?? false) || $battle['target'] !== $player
            || $battle['nextAt'] !== $deadline || $now >= $deadline || abs($angle) < .12) {
            return $battle;
        }

        $battle['target'] = null;
        $battle['actor'] = $player;
        $battle['event'] = 'dodge';
        $battle['fired'] = false;
        $battle['dodgeSide'] = $angle > 0 ? 1 : -1;
        $battle['nextAt'] = $now + 1500;
        return $battle;
    }

    public static function shoot(array $battle, int $player, float $aim, string $shot, int $now, ?float $bearing = null, int $chargeMs = 0): array
    {
        $previous = $battle['shots'][$player] ?? null;
        if ($battle['status'] !== 'active'
            || ($previous && ($previous['id'] === $shot || $now - $previous['at'] < 320))) {
            return $battle;
        }

        $battle['shots'][$player] = ['id' => $shot, 'at' => $now];
        $battle['actor'] = $player;
        $battle['shotBearing'] = $bearing;
        if (abs($aim) > .22) {
            $battle['event'] = 'miss';
            return $battle;
        }

        $power = 1 + min(2, intdiv($chargeMs, 450));
        $shieldHp = $battle['shieldHp'] ?? max(0, $battle['hp'] - 3);
        $solo = count($battle['players']) === 1;
        $interrupt = $battle['target'] !== null && ! ($battle['fired'] ?? false);
        $rescued = $interrupt && $battle['target'] !== $player;
        if ($interrupt) {
            $battle['chargeRequired'] ??= min(15, count($battle['players']) * 5);
            $battle['chargeHits'] = min($battle['chargeRequired'], ($battle['chargeHits'] ?? 0) + $power);
            if ($battle['chargeHits'] < $battle['chargeRequired']) {
                $battle['event'] = 'charge-hit';
                return $battle;
            }
            $battle['target'] = null;
            $battle['nextAt'] = $now + 1700;
        } elseif (! $solo && $shieldHp > 0 && $battle['last'] === $player) {
            $battle['event'] = 'blocked';
            return $battle;
        }

        if ($shieldHp > 0) {
            $battle['shieldHp'] = max(0, $shieldHp - $power);
            if ($battle['shieldHp'] === 0) {
                $battle['shieldReturnsAt'] = $now + 8000;
            }
        }

        $battle['last'] = $player;
        $battle['event'] = $interrupt ? ($rescued ? 'rescue' : 'interrupt') : 'hit';
        $battle['hp'] = max(0, $battle['hp'] - $power);
        if ($battle['hp'] === 0) {
            $battle['status'] = 'won';
        }
        return $battle;
    }
}
