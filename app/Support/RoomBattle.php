<?php

namespace App\Support;

class RoomBattle
{
    public static function start(array $players, int $now, int $attempt = 1): array
    {
        return [
            'attempt' => $attempt, 'hp' => 6, 'players' => array_fill_keys($players, 3),
            'target' => null, 'turn' => 0, 'nextAt' => $now + 5200,
            'last' => null, 'actor' => null, 'event' => 'start', 'status' => 'active',
            'shots' => [],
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
            $battle['actor'] = $battle['target'];
            $battle['nextAt'] = $now + 3300;
        } else {
            $target = $battle['target'];
            $battle['target'] = null;
            $battle['actor'] = $target;
            $battle['event'] = 'hurt';
            $battle['nextAt'] = $now + 4200;
            if (--$battle['players'][$target] === 0) {
                $battle['status'] = 'lost';
            }
        }
        return $battle;
    }

    public static function shoot(array $battle, int $player, float $aim, string $shot, int $now): array
    {
        $previous = $battle['shots'][$player] ?? null;
        if ($battle['status'] !== 'active'
            || ($previous && ($previous['id'] === $shot || $now - $previous['at'] < 320))) {
            return $battle;
        }

        $battle['shots'][$player] = ['id' => $shot, 'at' => $now];
        $battle['actor'] = $player;
        if (abs($aim) > .22) {
            $battle['event'] = 'miss';
            return $battle;
        }

        $solo = count($battle['players']) === 1;
        $interrupt = $battle['target'] !== null && ($solo || $battle['target'] !== $player);
        if ($interrupt) {
            $battle['target'] = null;
            $battle['nextAt'] = $now + 4300;
        } elseif (! $solo && $battle['hp'] > 3 && $battle['last'] === $player) {
            $battle['event'] = 'blocked';
            return $battle;
        }

        $battle['last'] = $player;
        $battle['event'] = $interrupt ? ($solo ? 'interrupt' : 'rescue') : 'hit';
        if (--$battle['hp'] === 0) {
            $battle['status'] = 'won';
        }
        return $battle;
    }
}
