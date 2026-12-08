<?php

namespace App\Http\Controllers;

use Illuminate\Support\Str;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use App\Models\Quest;

class QuestController extends Controller
{
    public function index()
    {
        return Quest::all();
    }

    public function store()
    {
        $quests = collect(request()->all())->values();
        foreach ($quests as $index => $quest) {
            if (isset($quest['image_target'])) {
                $this->validateTarget($quest['image_target'], $index);
            }
        }

        DB::transaction(function () use ($quests) {
            foreach ($quests as $index => $params) {
                $params['no'] = $index + 1;
                if (isset($params['id'])) {
                    Quest::findOrFail($params['id'])->fill($params)->save();
                } else {
                    Quest::create($params + ['code' => Str::uuid()]);
                }
            }
        });

        return Quest::all();
    }

    public function destroy(Quest $quest)
    {
        try {
            $quest->delete();
        } catch (QueryException $exception) {
            if (!in_array((string) $exception->getCode(), ['23000', '23503'], true)) {
                throw $exception;
            }

            return response()->json(['message' => 'プレイ記録で使われているチェックポイントは削除できません。'], 409);
        }

        return response()->noContent();
    }

    private function validateTarget($target, int $index): void
    {
        $prefix = 'data:image/jpeg;base64,';
        $bytes = is_string($target) && strlen($target) <= 180000 && str_starts_with($target, $prefix)
            ? base64_decode(substr($target, strlen($prefix)), true)
            : false;
        $size = $bytes ? @getimagesizefromstring($bytes) : false;
        if (!$size || $size[2] !== IMAGETYPE_JPEG || max($size[0], $size[1]) > 640) {
            throw ValidationException::withMessages([
                $index . '.image_target' => ['図柄の画像を撮り直してください。'],
            ]);
        }
    }
}
