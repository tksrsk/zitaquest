<?php

namespace App\Http\Controllers;

use App\Models\Quest;
use App\Models\Room;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RoomController extends Controller
{
    public function store()
    {
        $checkpoints = Quest::query()
            ->join('questions', 'questions.id', '=', 'quests.question_id')
            ->orderBy('quests.no')
            ->orderBy('quests.id')
            ->get(['quests.place', 'quests.code', 'questions.question', 'questions.hint', 'questions.answer']);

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
        $this->authorizeMember($request, $room);

        return response()->json(['room' => $this->snapshot($room)])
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

            $room->phase = 'searching';
            $room->version++;
            $room->save();

            return ['room' => $this->snapshot($room)];
        });
    }

    public function find(Request $request, Room $room)
    {
        return $this->advance($request, $room, 'searching', 'code');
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
                return $this->conflict($room);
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
            }

            $room->version++;
            $room->save();

            return ['room' => $this->snapshot($room)];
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

    private function authorizeMember(Request $request, Room $room): void
    {
        abort_unless($this->isHost($request, $room) || $this->player($request, $room), 403);
    }

    private function conflict(Room $room)
    {
        return response()->json([
            'message' => 'ルームの状態が更新されました。',
            'room' => $this->snapshot($room),
        ], 409);
    }

    private function snapshot(Room $room): array
    {
        $checkpoint = $room->checkpoints[$room->checkpoint_index] ?? null;

        return [
            'id' => $room->id,
            'phase' => $room->phase,
            'version' => $room->version,
            'completed' => $room->checkpoint_index,
            'total' => count($room->checkpoints),
            'place' => $room->phase === 'searching' ? $checkpoint['place'] : null,
            'question' => $room->phase === 'answering' ? $checkpoint['question'] : null,
            'hint' => $room->phase === 'answering' ? $checkpoint['hint'] : null,
            'finder' => $room->finder,
            'players' => $this->players($room)->orderBy('id')->get(['id', 'name']),
        ];
    }
}
