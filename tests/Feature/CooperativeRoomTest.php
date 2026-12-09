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

    public function test_question_deletion_preserves_questions_used_by_quests()
    {
        $quest = $this->checkpoint(1, '玄関', 'first', '問題', 'かさ');
        $question = Question::create(['level' => 1, 'question' => '未使用の問題', 'hint' => 'ヒント', 'answer' => 'かさ']);

        $this->deleteJson('/api/question/' . $quest->question_id)->assertStatus(409);
        $this->assertDatabaseHas('questions', ['id' => $quest->question_id]);
        $this->deleteJson('/api/question/' . $question->id)->assertNoContent();
        $this->assertDatabaseMissing('questions', ['id' => $question->id]);
    }

    public function test_checkpoint_deletion_preserves_play_records()
    {
        $unused = $this->checkpoint(1, '玄関', 'first', '問題', 'かさ');
        $used = $this->checkpoint(2, '本棚', 'second', '問題', 'つき');

        $this->deleteJson('/api/quest/' . $unused->id)->assertNoContent();
        $this->assertDatabaseMissing('quests', ['id' => $unused->id]);

        $this->postJson('/api/game')->assertCreated();
        $this->deleteJson('/api/quest/' . $used->id)->assertStatus(409);
        $this->assertDatabaseHas('quests', ['id' => $used->id]);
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
        $intro = $this->callRoom('POST', $base . '/start', $host['token'])
            ->assertOk()->assertJsonPath('room.phase', 'intro')->assertJsonPath('room.intro.durationMs', 18500)
            ->assertJsonPath('room.place', null)->assertJsonCount(2, 'room.players')->json('room');
        $this->postJson($base . '/join', ['name' => 'アキ'])->assertStatus(409);
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.phase', 'intro');
        $this->callRoom('POST', $base . '/skip-intro', $otherHost)->assertForbidden();
        $this->callRoom('POST', $base . '/find', $mio, ['version' => $intro['version'], 'code' => 'first'])->assertStatus(409);

        $start = $this->callRoom('POST', $base . '/skip-intro', $haru)
            ->assertOk()->assertJsonPath('room.phase', 'searching')->assertJsonPath('room.intro', null)
            ->assertJsonPath('room.place', '玄関')->assertJsonPath('room.question', null)->json('room');
        $this->callRoom('GET', $base, $host['token'])->assertOk()->assertJsonPath('room.phase', 'searching');
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.phase', 'searching');
        $this->callRoom('POST', $base . '/skip-intro', $mio)->assertOk()->assertJsonPath('room.version', $start['version']);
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

    public function test_only_the_host_can_delete_a_room_and_its_participants()
    {
        $this->checkpoint(1, '玄関', 'first', '問題', 'かさ');
        $host = $this->postJson('/api/rooms')->assertCreated()->json();
        $id = $host['room']['id'];
        $base = '/api/rooms/' . $id;
        $player = $this->postJson($base . '/join', ['name' => 'ハル'])->assertCreated()->json('token');
        $this->callRoom('POST', $base . '/start', $host['token'])->assertOk();

        $this->callRoom('DELETE', $base, $player)->assertForbidden();
        $this->callRoom('DELETE', $base, $host['token'])->assertNoContent();
        $this->assertDatabaseMissing('rooms', ['id' => $id]);
        $this->assertDatabaseMissing('room_players', ['room_id' => $id]);
        $this->callRoom('GET', $base, $player)->assertNotFound();
        $this->postJson($base . '/join', ['name' => 'ミオ'])->assertNotFound();
    }

    public function test_image_checkpoint_requires_each_player_to_find_the_pattern()
    {
        $checkpoint = $this->checkpoint(1, '玄関', 'existing-qr', '隠された問題', 'かさ');
        $image = 'data:image/jpeg;base64,registered-image';
        $checkpoint->update(['image_target' => $image]);
        $host = $this->postJson('/api/rooms')->assertCreated()->json();
        $base = '/api/rooms/' . $host['room']['id'];
        $haru = $this->postJson($base . '/join', ['name' => 'ハル'])->assertCreated()->json('token');
        $mio = $this->postJson($base . '/join', ['name' => 'ミオ'])->assertCreated()->json('token');
        $checkpoint->update(['image_target' => null]);

        $this->callRoom('POST', $base . '/start', $host['token'])->assertOk()
            ->assertJsonPath('room.phase', 'intro')->assertJsonPath('room.mode', 'image');
        $this->travelTo(now()->addSeconds(19));
        $start = $this->callRoom('GET', $base, $haru)->assertOk()
            ->assertJsonPath('room.phase', 'searching')->assertJsonPath('room.intro', null)->json('room');
        $this->travelBack();
        $this->getJson($base . '/image-target/0')->assertForbidden();
        $this->callRoom('GET', $base . '/image-target/0', $haru)->assertOk()->assertJsonPath('image', $image);
        $this->callRoom('POST', $base . '/find', $haru, ['version' => $start['version'], 'code' => 'existing-qr'])
            ->assertStatus(409)->assertJsonPath('room.phase', 'searching');

        $found = $this->callRoom('POST', $base . '/image-found', $haru, ['checkpoint' => 0])
            ->assertOk()->assertJsonPath('room.question', null)
            ->assertJsonPath('room.phase', 'found')->assertJsonPath('room.canAnswer', false)->json('room');
        $this->callRoom('POST', $base . '/image-found', $haru, ['checkpoint' => 0])
            ->assertOk()->assertJsonPath('room.version', $found['version']);
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.question', null)
            ->assertJsonPath('room.finder', 'ハル')->assertJsonPath('room.phase', 'searching');
        $this->callRoom('GET', $base, $host['token'])->assertOk()
            ->assertJsonPath('room.players.0.found', true)->assertJsonPath('room.players.1.found', false);
        $this->callRoom('POST', $base . '/answer', $haru, ['version' => $found['version'], 'answer' => 'かさ'])
            ->assertStatus(409)->assertJsonPath('room.completed', 0);

        $this->callRoom('POST', $base . '/image-found', $mio, ['checkpoint' => 0])
            ->assertOk()->assertJsonPath('room.question', null)->assertJsonPath('room.phase', 'battling')
            ->assertJsonPath('room.finder', 'ミオ')->assertJsonPath('room.battle.hp', 6);
        $shot = ['move' => 'shoot', 'checkpoint' => 0, 'attempt' => 1, 'aim' => 0, 'shot' => 'one', 'bearing' => -.75];
        $this->callRoom('POST', $base . '/battle', $host['token'], $shot)->assertForbidden();
        $this->callRoom('POST', $base . '/battle', $haru, $shot)
            ->assertOk()->assertJsonPath('room.battle.hp', 5);
        $this->callRoom('POST', $base . '/battle', $haru, $shot)
            ->assertOk()->assertJsonPath('room.battle.hp', 5);
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.battle.shotBearing', -.75);
        $this->travelTo(now()->addSecond());
        $this->callRoom('POST', $base . '/battle', $haru, array_replace($shot, ['shot' => 'blocked']))
            ->assertOk()->assertJsonPath('room.battle.event', 'blocked')->assertJsonPath('room.battle.hp', 5);

        $this->travelTo(now()->addSeconds(6));
        $this->callRoom('GET', $base . '?ar=1', $haru)->assertOk()->assertJsonPath('room.battle.event', 'aim');
        foreach ([900, 900, 900, 0] as $i => $chargeMs) {
            $this->travelTo(now()->addMilliseconds(350));
            $this->callRoom('GET', $base . '?ar=1', $haru)->assertOk();
            $token = $i % 2 === 0 ? $haru : $mio;
            $result = $this->callRoom('POST', $base . '/battle', $token, array_replace($shot, ['shot' => 'charge-' . $i, 'chargeMs' => $chargeMs]))
                ->assertOk()->assertJsonPath('room.battle.chargeHits', min(10, ($i + 1) * 3))
                ->assertJsonPath('room.battle.chargeRequired', 10);
            if ($i < 3) {
                $result->assertJsonPath('room.battle.event', 'charge-hit')->assertJsonPath('room.battle.hp', 5);
                $this->assertNotNull($result->json('room.battle.target'));
            }
        }
        $result->assertJsonPath('room.battle.event', 'rescue')
            ->assertJsonPath('room.battle.target', null)->assertJsonPath('room.battle.hp', 4);

        foreach ([$haru, $mio, $haru, $mio] as $i => $token) {
            $this->travelTo(now()->addMilliseconds(400));
            $result = $this->callRoom('POST', $base . '/battle', $token, array_replace($shot, ['shot' => 'hit-' . $i]))
                ->assertOk()->assertJsonPath('room.battle.hp', 3 - $i);
        }

        $result->assertJsonPath('room.phase', 'answering')->assertJsonPath('room.question', '隠された問題')
            ->assertJsonPath('room.canAnswer', true);
        $this->callRoom('GET', $base, $haru)->assertOk()->assertJsonPath('room.question', '隠された問題');
        $this->callRoom('POST', $base . '/answer', $haru, ['version' => $result->json('room.version'), 'answer' => 'かさ'])
            ->assertOk()->assertJsonPath('room.phase', 'finished');
        $this->travelBack();
        $this->callRoom('POST', $base . '/image-found', $mio, ['checkpoint' => 0])
            ->assertStatus(409)->assertJsonPath('room.phase', 'finished');
    }

    public function test_solo_player_can_break_the_shield_and_interrupt_the_guardian()
    {
        $quest = $this->checkpoint(1, '玄関', 'existing-qr', '隠された問題', 'かさ');
        $quest->update(['image_target' => 'data:image/jpeg;base64,registered-image']);
        $host = $this->postJson('/api/rooms')->assertCreated()->json();
        $base = '/api/rooms/' . $host['room']['id'];
        $player = $this->postJson($base . '/join', ['name' => 'ハル'])->assertCreated()->json('token');
        $this->callRoom('POST', $base . '/start', $host['token'])->assertOk();
        $this->callRoom('POST', $base . '/skip-intro', $host['token'])->assertOk();
        $this->callRoom('POST', $base . '/image-found', $player, ['checkpoint' => 0])
            ->assertOk()->assertJsonPath('room.phase', 'battling')->assertJsonPath('room.question', null);

        $shot = ['checkpoint' => 0, 'attempt' => 1, 'move' => 'shoot', 'aim' => 0];
        $this->callRoom('POST', $base . '/battle', $player, $shot + ['shot' => 'first'])
            ->assertOk()->assertJsonPath('room.battle.hp', 5);
        $this->travelTo(now()->addSeconds(6));
        $this->callRoom('GET', $base . '?ar=1', $player)->assertOk()->assertJsonPath('room.battle.event', 'aim');

        $this->callRoom('POST', $base . '/battle', $player, $shot + ['shot' => 'invalid', 'chargeMs' => 901])
            ->assertUnprocessable();
        $this->callRoom('POST', $base . '/battle', $player, $shot + ['shot' => 'full', 'chargeMs' => 900])
            ->assertOk()->assertJsonPath('room.battle.chargeRequired', 5)
            ->assertJsonPath('room.battle.chargeHits', 3)->assertJsonPath('room.battle.hp', 5);
        $this->travelTo(now()->addMilliseconds(450));
        $this->callRoom('POST', $base . '/battle', $player, $shot + ['shot' => 'half', 'chargeMs' => 450])
            ->assertOk()->assertJsonPath('room.battle.chargeHits', 5)->assertJsonPath('room.battle.hp', 3)
            ->assertJsonPath('room.battle.event', 'interrupt')->assertJsonPath('room.battle.target', null);

        $this->travelTo(now()->addMilliseconds(900));
        $result = $this->callRoom('POST', $base . '/battle', $player, $shot + ['shot' => 'finish', 'chargeMs' => 900])
            ->assertOk()->assertJsonPath('room.battle.hp', 0);

        $result->assertJsonPath('room.phase', 'answering')->assertJsonPath('room.question', '隠された問題');
        $this->travelBack();
    }

    public function test_only_the_targeted_player_can_dodge_the_current_attack()
    {
        $quest = $this->checkpoint(1, '玄関', 'existing-qr', '隠された問題', 'かさ');
        $quest->update(['image_target' => 'data:image/jpeg;base64,registered-image']);
        $host = $this->postJson('/api/rooms')->assertCreated()->json();
        $base = '/api/rooms/' . $host['room']['id'];
        $haru = $this->postJson($base . '/join', ['name' => 'ハル'])->assertCreated()->json('token');
        $mio = $this->postJson($base . '/join', ['name' => 'ミオ'])->assertCreated()->json('token');
        $this->callRoom('POST', $base . '/start', $host['token'])->assertOk();
        $this->callRoom('POST', $base . '/skip-intro', $host['token'])->assertOk();
        foreach ([$haru, $mio] as $token) {
            $this->callRoom('POST', $base . '/image-found', $token, ['checkpoint' => 0])->assertOk();
        }
        $this->travelTo(now()->addSeconds(4));
        $room = $this->callRoom('GET', $base . '?ar=1', $haru)->assertOk()->assertJsonPath('room.battle.event', 'aim')->json('room');
        $move = ['move' => 'dodge', 'checkpoint' => 0, 'attempt' => 1, 'angle' => .24, 'deadline' => $room['battle']['nextAt']];
        $this->callRoom('POST', $base . '/battle', $haru, $move)->assertOk()->assertJsonPath('room.battle.event', 'aim');

        $this->travelTo(now()->addMilliseconds(1500));
        $room = $this->callRoom('GET', $base . '?ar=1', $haru)->assertOk()->assertJsonPath('room.battle.event', 'fire')->json('room');
        $deadline = $room['battle']['nextAt'];
        $move['deadline'] = $deadline;
        $this->callRoom('POST', $base . '/battle', $mio, $move)->assertOk()->assertJsonPath('room.battle.event', 'fire');
        $this->callRoom('POST', $base . '/battle', $haru, array_replace($move, ['angle' => .05]))
            ->assertOk()->assertJsonPath('room.battle.event', 'fire');
        $this->callRoom('POST', $base . '/battle', $haru, array_replace($move, ['deadline' => $deadline - 1]))
            ->assertOk()->assertJsonPath('room.battle.event', 'fire');
        $this->callRoom('POST', $base . '/battle', $haru, $move)->assertOk()
            ->assertJsonPath('room.battle.event', 'dodge')->assertJsonPath('room.battle.target', null)
            ->assertJsonPath('room.battle.players', $room['battle']['players']);
        $this->callRoom('GET', $base, $mio)->assertOk()->assertJsonPath('room.battle.event', 'dodge');
        $this->travelBack();
    }

    public function test_attacks_retarget_to_visible_players_and_pause_if_none_are_visible()
    {
        $battle = \App\Support\RoomBattle::start([1, 2], 1000);
        $this->assertSame($battle, \App\Support\RoomBattle::tick($battle, 3300));
        $battle = \App\Support\RoomBattle::reportVisibility($battle, 1, true, 3300);
        $battle = \App\Support\RoomBattle::tick($battle, 3300);
        $this->assertSame(1, $battle['target']);

        $battle = \App\Support\RoomBattle::reportVisibility($battle, 2, true, 4000);
        $battle = \App\Support\RoomBattle::reportVisibility($battle, 1, false, 4000);
        $battle = \App\Support\RoomBattle::tick($battle, 4000);
        $this->assertSame(2, $battle['target']);
        $this->assertSame(4800, $battle['nextAt']);

        $battle = \App\Support\RoomBattle::tick($battle, 7300);
        $this->assertNull($battle['target']);
        $this->assertSame([1 => 3, 2 => 3], $battle['players']);
    }

    public function test_a_fired_attack_hits_even_if_the_target_disappears()
    {
        $battle = \App\Support\RoomBattle::start([1, 2], 1000);
        $battle = \App\Support\RoomBattle::reportVisibility($battle, 1, true, 3300);
        $battle = \App\Support\RoomBattle::tick($battle, 3300);
        $battle = \App\Support\RoomBattle::reportVisibility($battle, 1, true, 4800);
        $battle = \App\Support\RoomBattle::tick($battle, 4800);
        $this->assertTrue($battle['fired']);
        $this->assertSame(3, $battle['players'][1]);

        $battle = \App\Support\RoomBattle::reportVisibility($battle, 1, false, 4900);
        $battle = \App\Support\RoomBattle::reportVisibility($battle, 2, true, 4900);
        $battle = \App\Support\RoomBattle::tick($battle, 4900);
        $this->assertSame(1, $battle['target']);
        $battle = \App\Support\RoomBattle::tick($battle, 6000);
        $this->assertSame('hurt', $battle['event']);
        $this->assertSame([1 => 2, 2 => 3], $battle['players']);
    }

    public function test_broken_shield_regenerates_independently_of_health()
    {
        $battle = \App\Support\RoomBattle::start([1, 2], 1000);
        $battle = \App\Support\RoomBattle::shoot($battle, 1, 0, 'full', 1000, null, 900);
        $this->assertSame(0, $battle['shieldHp']);
        $this->assertSame(0, \App\Support\RoomBattle::tick($battle, 8999)['shieldHp']);
        $battle = \App\Support\RoomBattle::tick($battle, 9000);
        $this->assertSame(3, $battle['shieldHp']);
        $this->assertSame(3, $battle['hp']);

        $battle = \App\Support\RoomBattle::shoot($battle, 1, 0, 'first', 9100);
        $battle = \App\Support\RoomBattle::shoot($battle, 1, 0, 'blocked', 9500);
        $this->assertSame('blocked', $battle['event']);
        $this->assertSame(2, $battle['hp']);
    }

    public function test_quest_rejects_invalid_image_data()
    {
        $quest = $this->checkpoint(1, '玄関', 'existing-qr', '隠された問題', 'かさ');
        $this->postJson('/api/quest', [[
            'id' => $quest->id,
            'image_target' => 'data:image/jpeg;base64,bm90IGFuIGltYWdl',
        ]])->assertUnprocessable()->assertJsonValidationErrors('0.image_target');

        $this->assertNull($quest->fresh()->image_target);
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
