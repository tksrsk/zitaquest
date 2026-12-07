<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class CreateCooperativeRooms extends Migration
{
    public function up()
    {
        Schema::create('rooms', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('host_token_hash', 64);
            $table->json('checkpoints');
            $table->string('phase')->default('waiting');
            $table->unsignedInteger('checkpoint_index')->default(0);
            $table->unsignedInteger('version')->default(0);
            $table->string('finder', 30)->nullable();
            $table->timestamps();
        });

        Schema::create('room_players', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('room_id')->constrained('rooms')->cascadeOnDelete();
            $table->string('name', 30);
            $table->string('token_hash', 64);
            $table->unique(['room_id', 'token_hash']);
        });
    }

    public function down()
    {
        Schema::dropIfExists('room_players');
        Schema::dropIfExists('rooms');
    }
}
