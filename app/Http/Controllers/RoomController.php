<?php

namespace App\Http\Controllers;

use App\Models\Quest;
use App\Models\Room;
use App\Support\RoomBattle;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RoomController extends Controller
{
    private const INTRO_DURATION_MS = 18500;
    public function store()
    {
        $checkpoints = Quest::query()
            ->join('questions', 'questions.id', '=', 'quests.question_id')
            ->orderBy('quests.no')
            ->orderBy('quests.id')
            ->get(['quests.place', 'quests.code', 'quests.image_target', 'questions.question', 'questions.hint', 'questions.answer']);

        if ($checkpoints->isEmpty()) {
            throw ValidationException::withMessages(['room' => ['先にゲームのクエストを登録してください。']]);
        }

        $token = Str::random(64);
        $room = new Room;
        $room->id = (string) Str::uuid();
        $room->host_token_hash = hash('sha256', $token);
        $room->checkpoints = $checkpoints->toArray();
        $room->save();

        return response()->json(['token' => $token, 'room' => $this->snapshot($room)], 201);
    }

    public function join(Request $request, Room $room)
    {
        $name = $request->validate(['name' => 'required|string|max:30'])['name'];

        return DB::transaction(function () use ($room, $name) {
            $room = $this->lock($room);

            if ($room->phase !== 'waiting') {
                return response()->json(['message' => 'このルームの探索はすでに始まっています。'], 409);
            }

            $token = Str::random(64);
            $playerId = DB::table('room_players')->insertGetId([
                'room_id' => $room->id,
                'name' => $name,
                'token_hash' => hash('sha256', $token),
            ]);
            $room->increment('version');

            return response()->json([
                'token' => $token,
                'playerId' => $playerId,
                'room' => $this->snapshot($room),
            ], 201);
        });
    }

    public function show(Request $request, Room $room)
    {
        $host = $this->isHost($request, $room);
        $player = $host ? null : $this->player($request, $room);
        abort_unless($host || $player, 403);

        if ($room->phase === 'intro' && $room->intro_ends_at <= $this->battleTime()) {
            $room = DB::transaction(function () use ($room) {
                $room = $this->lock($room);
                $this->finishIntro($room);
                return $room;
            });
        }

        $visibility = $player ? $request->query('ar') : null;
        if ($room->phase === 'battling' && $room->battle['status'] === 'active') {
            $room = DB::transaction(function () use ($room, $player, $visibility) {
                $room = $this->lock($room);
                if ($room->phase === 'battling') {
                    $now = $this->battleTime();
                    $battle = $room->battle;
                    if (in_array($visibility, ['0', '1'], true)) {
                        $battle = RoomBattle::reportVisibility($battle, (int) $player->id, $visibility === '1', $now);
                    }
                    $this->saveBattle($room, RoomBattle::tick($battle, $now));
                }

                return $room;
            });
        }

        return response()->json(['room' => $this->snapshot($room, $player->id ?? null)])
            ->header('Cache-Control', 'private, no-store');
    }

    public function start(Request $request, Room $room)
    {
        abort_unless($this->isHost($request, $room), 403);

        return DB::transaction(function () use ($room) {
            $room = $this->lock($room);
            if ($room->phase !== 'waiting') {
                return $this->conflict($room);
            }

            if (!$this->players($room)->exists()) {
                throw ValidationException::withMessages(['room' => ['参加者がそろってから開始してください。']]);
            }

            $room->phase = 'intro';
            $room->intro_ends_at = $this->battleTime() + self::INTRO_DURATION_MS;
            $room->version++;
            $room->save();

            return ['room' => $this->snapshot($room)];
        });
    }

    public function skipIntro(Request $request, Room $room)
    {
        $host = $this->isHost($request, $room);
        $player = $host ? null : $this->player($request, $room);
        abort_unless($host || $player, 403);

        return DB::transaction(function () use ($room, $player) {
            $room = $this->lock($room);
            $this->finishIntro($room);
            return ['room' => $this->snapshot($room, $player->id ?? null)];
        });
    }

    private function finishIntro(Room $room): void
    {
        if ($room->phase !== 'intro') {
            return;
        }

        $room->phase = 'searching';
        $room->intro_ends_at = null;
        $room->version++;
        $room->save();
    }

    public function destroy(Request $request, Room $room)
    {
        abort_unless($this->isHost($request, $room), 403);

        DB::transaction(function () use ($room) {
            $this->lock($room)->delete();
        });

        return response()->noContent();
    }

    public function find(Request $request, Room $room)
    {
        return $this->advance($request, $room, 'searching', 'code');
    }

    public function imageTarget(Request $request, Room $room, int $checkpoint)
    {
        abort_unless($this->player($request, $room), 403);
        abort_unless($room->checkpoint_index === $checkpoint && in_array($room->phase, ['searching', 'battling'], true), 404);

        $target = $room->checkpoints[$checkpoint]['image_target'] ?? null;
        abort_unless($target, 404);

        return response()->json(['image' => $target])->header('Cache-Control', 'private, no-store');
    }

    public function imageFound(Request $request, Room $room)
    {
        $player = $this->player($request, $room);
        abort_unless($player, 403);
        $input = $request->validate(['checkpoint' => 'required|integer|min:0']);

        return DB::transaction(function () use ($room, $player, $input) {
            $room = $this->lock($room);
            $index = $room->checkpoint_index;
            if ((int) $input['checkpoint'] !== $index || ! $this->isImageRound($room)) {
                return $this->conflict($room, $player->id);
            }

            $members = $this->players($room);
            if ((clone $members)->where('id', $player->id)->where('found_checkpoint', $index)->exists()) {
                return ['room' => $this->snapshot($room, $player->id)];
            }

            (clone $members)->where('id', $player->id)->update(['found_checkpoint' => $index]);
            $room->finder = $player->name;
            if (! $members->where(function ($query) use ($index) {
                $query->whereNull('found_checkpoint')->orWhere('found_checkpoint', '!=', $index);
            })->exists()) {
                $ids = $this->players($room)->orderBy('id')->pluck('id')->map(fn ($id) => (int) $id)->all();
                $room->phase = 'battling';
                $room->battle = RoomBattle::start($ids, $this->battleTime());
            }
            $room->version++;
            $room->save();

            return ['room' => $this->snapshot($room, $player->id)];
        });
    }

    public function battle(Request $request, Room $room)
    {
        $player = $this->player($request, $room);
        abort_unless($player, 403);
        $input = $request->validate([
            'checkpoint' => 'required|integer|min:0',
            'attempt' => 'required|integer|min:1',
            'move' => 'required|in:shoot,retry,dodge',
            'aim' => 'required_if:move,shoot|numeric|between:-4,4',
            'shot' => 'required_if:move,shoot|string|max:40',
            'deadline' => 'required_if:move,dodge|integer|min:1',
            'angle' => 'required_if:move,dodge|numeric|between:-3.142,3.142',
            'chargeMs' => 'nullable|integer|between:0,900',
            'bearing' => 'nullable|numeric|between:-3.142,3.142',
        ]);

        return DB::transaction(function () use ($room, $player, $input) {
            $room = $this->lock($room);
            if ($room->phase !== 'battling' || $room->checkpoint_index !== (int) $input['checkpoint']
                || $room->battle['attempt'] !== (int) $input['attempt']) {
                return $this->conflict($room, $player->id);
            }

            $now = $this->battleTime();
            $battle = RoomBattle::tick($room->battle, $now);
            if ($input['move'] === 'retry' && $battle['status'] === 'lost') {
                $battle = RoomBattle::start(array_keys($battle['players']), $now, $battle['attempt'] + 1);
            } elseif ($input['move'] === 'dodge') {
                $battle = RoomBattle::dodge($battle, (int) $player->id, (int) $input['deadline'], (float) $input['angle'], $now);
            } elseif ($input['move'] === 'shoot') {
                $battle = RoomBattle::shoot($battle, (int) $player->id, (float) $input['aim'], $input['shot'], $now,
                    isset($input['bearing']) ? (float) $input['bearing'] : null, (int) ($input['chargeMs'] ?? 0));
            }

            $this->saveBattle($room, $battle);
            return ['room' => $this->snapshot($room, $player->id)];
        });
    }

    private function battleTime(): int
    {
        return (int) now()->getPreciseTimestamp(3);
    }

    private function saveBattle(Room $room, array $battle): void
    {
        if ($battle === $room->battle) return;

        $before = $room->battle;
        $publicBattle = $battle;
        unset($before['visibleAt'], $publicBattle['visibleAt']);
        $room->battle = $battle;
        if ($battle['status'] === 'won') {
            $room->phase = 'answering';
        }
        if ($before !== $publicBattle) {
            $room->version++;
        }
        $room->save();
    }

    public function answer(Request $request, Room $room)
    {
        return $this->advance($request, $room, 'answering', 'answer');
    }

    private function advance(Request $request, Room $room, string $phase, string $field)
    {
        $player = $this->player($request, $room);
        abort_unless($player, 403);

        $input = $request->validate([
            'version' => 'required|integer|min:0',
            $field => 'required|string|max:' . ($field === 'code' ? 1024 : 255),
        ]);

        return DB::transaction(function () use ($room, $player, $input, $phase, $field) {
            $room = $this->lock($room);
            if ($room->phase !== $phase || $room->version !== (int) $input['version']) {
                return $this->conflict($room, $player->id);
            }

            if ($field === 'code' && $this->isImageRound($room)) {
                return $this->conflict($room, $player->id);
            }

            $expected = $room->checkpoints[$room->checkpoint_index][$field];

            if ($field === 'code') {
                if (!hash_equals($expected, $input[$field])) {
                    throw ValidationException::withMessages(['code' => ['この場所のQRとはちがいます。']]);
                }
                $room->finder = $player->name;
                $room->phase = 'answering';
            } else {
                if ($this->normalizeAnswer($expected) !== $this->normalizeAnswer($input[$field])) {
                    throw ValidationException::withMessages(['answer' => ['ちがうみたい。もういちど考えてみよう！']]);
                }
                $room->checkpoint_index++;
                $room->phase = $room->checkpoint_index < count($room->checkpoints) ? 'searching' : 'finished';
                $room->finder = null;
                $room->battle = null;
            }

            $room->version++;
            $room->save();

            return ['room' => $this->snapshot($room, $player->id)];
        });
    }

    private function normalizeAnswer(string $answer): string
    {
        return mb_convert_kana(mb_convert_kana(trim($answer), 'KVas', 'UTF-8'), 'c', 'UTF-8');
    }

    private function lock(Room $room): Room
    {
        return Room::query()->lockForUpdate()->findOrFail($room->id);
    }

    private function isHost(Request $request, Room $room): bool
    {
        return hash_equals($room->host_token_hash, $this->tokenHash($request));
    }

    private function tokenHash(Request $request): string
    {
        return hash('sha256', (string) $request->bearerToken());
    }

    private function players(Room $room)
    {
        return DB::table('room_players')->where('room_id', $room->id);
    }

    private function player(Request $request, Room $room)
    {
        return $this->players($room)->where('token_hash', $this->tokenHash($request))->first();
    }

    private function isImageRound(Room $room): bool
    {
        return in_array($room->phase, ['intro', 'searching', 'battling', 'answering'], true)
            && !empty($room->checkpoints[$room->checkpoint_index]['image_target']);
    }

    private function conflict(Room $room, ?int $playerId = null)
    {
        return response()->json([
            'message' => 'ルームの状態が更新されました。',
            'room' => $this->snapshot($room, $playerId),
        ], 409);
    }

    private function snapshot(Room $room, ?int $playerId = null): array
    {
        $checkpoint = $room->checkpoints[$room->checkpoint_index] ?? null;
        $image = $this->isImageRound($room);
        $players = $this->players($room)->orderBy('id')->get(['id', 'name', 'found_checkpoint'])
            ->map(function ($player) use ($room, $image) {
                return [
                    'id' => (int) $player->id,
                    'name' => $player->name,
                    'found' => $image && $player->found_checkpoint !== null
                        && (int) $player->found_checkpoint === $room->checkpoint_index,
                ];
            });
        $found = $image && ($playerId === null
            ? $players->contains('found', true)
            : $players->contains(fn ($player) => $player['id'] === $playerId && $player['found']));
        $phase = $room->phase === 'searching' && $found && $playerId !== null ? 'found' : $room->phase;
        $showQuestion = $room->phase === 'answering';
        $battle = in_array($room->phase, ['battling', 'answering'], true) ? $room->battle : null;
        if ($battle !== null) {
            unset($battle['shots'], $battle['turn'], $battle['visibleAt']);
        }

        return [
            'id' => $room->id,
            'phase' => $phase,
            'version' => $room->version,
            'completed' => $room->checkpoint_index,
            'total' => count($room->checkpoints),
            'mode' => $image ? 'image' : 'qr',
            'intro' => $room->phase === 'intro' ? [
                'durationMs' => self::INTRO_DURATION_MS,
                'remainingMs' => max(0, $room->intro_ends_at - $this->battleTime()),
            ] : null,
            'canAnswer' => $room->phase === 'answering',
            'place' => $room->phase !== 'intro' && ($room->phase === 'searching' || $image) ? $checkpoint['place'] : null,
            'question' => $showQuestion ? $checkpoint['question'] : null,
            'hint' => $showQuestion ? $checkpoint['hint'] : null,
            'finder' => $room->finder,
            'battle' => $battle,
            'players' => $players,
        ];
    }
}
