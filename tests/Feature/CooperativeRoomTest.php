<?php

namespace Tests\Feature;

use App\Models\Quest;
use App\Models\Question;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CooperativeRoomTest extends TestCase
{
    use RefreshDatabase;

    public function createApplication()
    {
        $app = parent::createApplication();
        // Keep RefreshDatabase on an isolated database even when .env points to MySQL.
        $app['config']->set('database.default', 'sqlite');
        $app['config']->set('database.connections.sqlite.database', ':memory:');

        return $app;
    }

    public function test_room_requires_checkpoints()
    {
        $this->postJson('/api/rooms')->assertUnprocessable()->assertJsonValidationErrors('room');
    }

    public function test_players_share_progress_and_duplicate_requests_cannot_advance_it()
    {
        $second = $this->checkpoint(2, '本棚', 'second', '夜に光るものは？', 'つき');
        $first = $this->checkpoint(1, '玄関', 'first', '食べられないパンは？', 'ふらいぱん');
        $host = $this->postJson('/api/rooms')->assertCreated()->json();
        $base = '/api/rooms/' . $host['room']['id'];

        Question::whereKey($first->question_id)->update(['question' => '編集中の問題']);
        $second->update(['place' => '編集後の行き先']);

        $this->getJson($base)->assertForbidden();
        $this->callRoom('POST', $base . '/start', $host['token'])->assertUnprocessable();
        $this->postJson($base . '/join', ['name' => '  '])->assertUnprocessable();

        $haru = $this->postJson($base . '/join', ['name' => 'ハル'])->assertCreated()->json('token');
        $mio = $this->postJson($base . '/join', ['name' => 'ミオ'])->assertCreated()->json('token');
        $otherHost = $this->postJson('/api/rooms')->assertCreated()->json('token');

        $this->callRoom('GET', $base, $otherHost)->assertForbidden();
        $this->callRoom('POST', $base . '/start', $haru)->assertForbidden();
        $start = $this->callRoom('POST', $base . '/start', $host['token'])
            ->assertOk()->assertJsonPath('room.phase', 'searching')
            ->assertJsonPath('room.place', '玄関')->assertJsonPath('room.question', null)
            ->assertJsonCount(2, 'room.players')->json('room');

        $this->postJson($base . '/join', ['name' => 'アキ'])->assertStatus(409);
        $this->callRoom('POST', $base . '/find', $host['token'], ['version' => $start['version'], 'code' => 'first'])
            ->assertForbidden();
        $this->callRoom('POST', $base . '/find', $mio, ['version' => $start['version'], 'code' => 'second'])
            ->assertUnprocessable()->assertJsonValidationErrors('code');

        $found = $this->callRoom('POST', $base . '/find', $haru, ['version' => $start['version'], 'code' => 'first'])
            ->assertOk()->assertJsonPath('room.finder', 'ハル')
            ->assertJsonPath('room.question', '食べられないパンは？')->json('room');
        $this->callRoom('POST', $base . '/find', $mio, ['version' => $start['version'], 'code' => 'first'])
            ->assertStatus(409)->assertJsonPath('room.finder', 'ハル')->assertJsonPath('room.version', $found['version']);
        $shared = $this->callRoom('GET', $base, $mio)->assertOk()
            ->assertJsonPath('room.version', $found['version'])->json('room');
        $this->assertArrayNotHasKey('answer', $shared);
        $this->assertArrayNotHasKey('checkpoints', $shared);
        $this->callRoom('GET', $base, $host['token'])->assertOk()->assertJsonPath('room.finder', 'ハル');

        $this->callRoom('POST', $base . '/answer', $mio, ['version' => $found['version'], 'answer' => 'パン'])
            ->assertUnprocessable()->assertJsonValidationErrors('answer');
        $next = $this->callRoom('POST', $base . '/answer', $mio, ['version' => $found['version'], 'answer' => 'フライパン'])
            ->assertOk()->assertJsonPath('room.place', '本棚')->assertJsonPath('room.completed', 1)->json('room');
        $this->callRoom('POST', $base . '/answer', $haru, ['version' => $found['version'], 'answer' => 'ふらいぱん'])
            ->assertStatus(409)->assertJsonPath('room.version', $next['version']);

        $found = $this->callRoom('POST', $base . '/find', $mio, ['version' => $next['version'], 'code' => 'second'])
            ->assertOk()->assertJsonPath('room.finder', 'ミオ')->json('room');
        $this->callRoom('POST', $base . '/answer', $haru, ['version' => $found['version'], 'answer' => 'つき'])
            ->assertOk()->assertJsonPath('room.phase', 'finished')->assertJsonPath('room.completed', 2);
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.phase', 'finished');
    }

    private function checkpoint(int $order, string $place, string $code, string $text, string $answer): Quest
    {
        $question = Question::create(['level' => 1, 'question' => $text, 'answer' => $answer, 'hint' => 'ヒント']);

        return Quest::create([
            'no' => $order,
            'question_id' => $question->id,
            'place' => $place,
            'code' => $code,
        ]);
    }

    private function callRoom(string $method, string $uri, string $token, array $data = [])
    {
        return $this->json($method, $uri, $data, ['Authorization' => 'Bearer ' . $token]);
    }
}
