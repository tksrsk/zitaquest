<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

class AddImageCheckpoints extends Migration
{
    public function up()
    {
        Schema::table('quests', function (Blueprint $table) {
            $table->mediumText('image_target')->nullable();
        });

        Schema::table('room_players', function (Blueprint $table) {
            $table->unsignedInteger('found_checkpoint')->nullable();
        });
    }

    public function down()
    {
        Schema::table('room_players', function (Blueprint $table) {
            $table->dropColumn('found_checkpoint');
        });

        Schema::table('quests', function (Blueprint $table) {
            $table->dropColumn('image_target');
        });
    }
}
