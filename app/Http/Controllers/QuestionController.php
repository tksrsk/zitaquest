<?php

namespace App\Http\Controllers;

use App\Models\Question;
use Illuminate\Database\QueryException;

class QuestionController extends Controller
{
    public function index()
    {
        return Question::all()->keyBy('id');
    }

    public function store()
    {
        $params = request()->all();

        if (isset($params['id'])) {
            return Question::findOrFail($params['id'])->fill($params)->save();
        } else {
            return Question::create($params);
        }
    }

    public function destroy(Question $question)
    {
        try {
            $question->delete();
        } catch (QueryException $exception) {
            if (!in_array((string) $exception->getCode(), ['23000', '23503'], true)) {
                throw $exception;
            }

            return response()->json(['message' => 'クエストやプレイ記録で使われている問題は削除できません。'], 409);
        }

        return response()->noContent();
    }
}
