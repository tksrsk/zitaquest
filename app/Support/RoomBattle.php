<?php

namespace App\Support;

class RoomBattle
{
    public static function start(array $players, int $now, int $attempt = 1): array
    {
        return [
            'attempt' => $attempt, 'hp' => 6, 'players' => array_fill_keys($players, 3),
            'target' => null, 'turn' => 0, 'nextAt' => $now + 3200,
            'last' => null, 'actor' => null, 'event' => 'start', 'status' => 'active',
            'shots' => [],
            'chargeHits' => 0, 'chargeRequired' => min(15, count($players) * 5),
        ];
    }

    public static function tick(array $battle, int $now): array
    {
        if ($battle['status'] !== 'active' || $now < $battle['nextAt']) {
            return $battle;
        }
        $players = array_keys($battle['players']);
        if ($battle['target'] === null) {
            $battle['target'] = $players[$battle['turn']++ % count($players)];
            $battle['event'] = 'aim';
            $battle['chargeHits'] = 0;
            $battle['chargeRequired'] = min(15, count($players) * 5);
            $battle['actor'] = $battle['target'];
            $battle['nextAt'] = $now + 3300;
        } else {
            $target = $battle['target'];
            $battle['target'] = null;
            $battle['actor'] = $target;
            $battle['event'] = 'hurt';
            $battle['nextAt'] = $now + 2100;
            if (--$battle['players'][$target] === 0) {
                $battle['status'] = 'lost';
            }
        }
        return $battle;
    }

    public static function dodge(array $battle, int $player, int $deadline, float $angle, int $now): array
    {
        if ($battle['status'] !== 'active' || $battle['target'] !== $player
            || $battle['nextAt'] !== $deadline || $now >= $deadline || abs($angle) < .18) {
            return $battle;
        }

        $battle['target'] = null;
        $battle['actor'] = $player;
        $battle['event'] = 'dodge';
        $battle['dodgeSide'] = $angle > 0 ? 1 : -1;
        $battle['nextAt'] = $now + 2100;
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
        $solo = count($battle['players']) === 1;
        $interrupt = $battle['target'] !== null;
        $rescued = $interrupt && $battle['target'] !== $player;
        if ($interrupt) {
            $battle['chargeRequired'] ??= min(15, count($battle['players']) * 5);
            $battle['chargeHits'] = min($battle['chargeRequired'], ($battle['chargeHits'] ?? 0) + $power);
            if ($battle['chargeHits'] < $battle['chargeRequired']) {
                $battle['event'] = 'charge-hit';
                return $battle;
            }
            $battle['target'] = null;
            $battle['nextAt'] = $now + 2300;
        } elseif (! $solo && $battle['hp'] > 3 && $battle['last'] === $player) {
            $battle['event'] = 'blocked';
            return $battle;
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
