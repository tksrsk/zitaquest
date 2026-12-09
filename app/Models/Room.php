<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Room extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $attributes = [
        'phase' => 'waiting',
        'checkpoint_index' => 0,
        'version' => 0,
    ];

    protected $casts = [
        'checkpoints' => 'array',
        'battle' => 'array',
        'intro_ends_at' => 'integer',
        'checkpoint_index' => 'integer',
        'version' => 'integer',
    ];
}
