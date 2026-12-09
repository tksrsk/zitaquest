<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
|
| Here is where you can register API routes for your application. These
| routes are loaded by the RouteServiceProvider within a group which
| is assigned the "api" middleware group. Enjoy building your API!
|
*/

Route::middleware('auth:api')->get('/user', function (Request $request) {
    return $request->user();
});

Route::resource('question', App\Http\Controllers\QuestionController::class);
Route::resource('quest', App\Http\Controllers\QuestController::class);
Route::resource('game', App\Http\Controllers\GameController::class);
Route::post('game/find', [App\Http\Controllers\GameController::class, 'find']);
Route::post('game/answer', [App\Http\Controllers\GameController::class, 'answer']);

Route::prefix('rooms')->group(function () {
    Route::post('/', [App\Http\Controllers\RoomController::class, 'store']);
    Route::get('{room}', [App\Http\Controllers\RoomController::class, 'show'])
        ->withoutMiddleware('throttle:api')->middleware('throttle:room-state');
    Route::delete('{room}', [App\Http\Controllers\RoomController::class, 'destroy']);
    Route::post('{room}/join', [App\Http\Controllers\RoomController::class, 'join']);
    Route::post('{room}/start', [App\Http\Controllers\RoomController::class, 'start']);
    Route::post('{room}/skip-intro', [App\Http\Controllers\RoomController::class, 'skipIntro']);
    Route::get('{room}/image-target/{checkpoint}', [App\Http\Controllers\RoomController::class, 'imageTarget'])
        ->whereNumber('checkpoint');
    Route::post('{room}/image-found', [App\Http\Controllers\RoomController::class, 'imageFound']);
    Route::post('{room}/find', [App\Http\Controllers\RoomController::class, 'find']);
    Route::post('{room}/battle', [App\Http\Controllers\RoomController::class, 'battle']);
    Route::post('{room}/answer', [App\Http\Controllers\RoomController::class, 'answer']);
});
