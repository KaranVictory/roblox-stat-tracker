
const PLACE_ID = "137963004715711";

const BASE_URL = "https://games.roblox.com";

async function getJson(url) {
    const response = await fetch(url, {
        headers: {
            "Accept": "application/json"
        }
    });

    if (!response.ok) {
        throw new Error(
            `Roblox API Error: ${response.status}`
        );
    }

    return await response.json();
}

function numberOrNull(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

async function collect(env) {
    const now = new Date();
    const timestamp = now.toISOString();

    try {
        // 1. Place ID -> Universe ID
        const mapping = await getJson(
            `https://apis.roblox.com/universes/v1/places/${PLACE_ID}/universe`
        );

        const universeId = mapping.universeId;

        if (!universeId) {
            throw new Error("Universe ID 변환 실패");
        }

        // 2. 게임 정보와 투표 정보 가져오기
        const [gameResult, voteResult] = await Promise.all([
            getJson(
                `${BASE_URL}/v1/games?universeIds=${universeId}`
            ),
            getJson(
                `${BASE_URL}/v1/games/votes?universeIds=${universeId}`
            )
        ]);

        const game = gameResult.data?.[0];
        const votes = voteResult.data?.[0];

        if (!game) {
            throw new Error("게임 정보를 찾을 수 없음");
        }

        const playing = numberOrNull(game.playing);
        const visits = numberOrNull(game.visits);
        const upVotes = numberOrNull(votes?.upVotes);
        const downVotes = numberOrNull(votes?.downVotes);

        if (visits === null) {
            throw new Error("방문 횟수 데이터가 없음");
        }

        // 3. 한국 날짜 계산
        const kst = new Date(
            now.getTime() + 9 * 60 * 60 * 1000
        );

        const date = kst.toISOString().slice(0, 10);

        const dayStart = new Date(
            `${date}T00:00:00+09:00`
        ).toISOString();

        // 4. 오늘의 기존 기록 확인
        const existing = await env.DB.prepare(`
            SELECT * FROM daily_stats
            WHERE date = ?
        `).bind(date).first();

        let baseline;
        let isPartial;

        if (existing) {
            baseline = existing.baseline_visits;
            isPartial = existing.is_partial;
        } else {
            // 자정 이전 가장 최근 기록
            const previous = await env.DB.prepare(`
                SELECT visits FROM snapshots
                WHERE collected_at < ?
                ORDER BY collected_at DESC
                LIMIT 1
            `).bind(dayStart).first();

            baseline = previous
                ? previous.visits
                : visits;

            isPartial = previous ? 0 : 1;
        }

        // 방문 수가 초기화된 경우 처리
        if (visits < baseline) {
            baseline = visits;
            isPartial = 1;
        }

        const dailyVisits = Math.max(
            0,
            visits - baseline
        );

        // 5. 통계 기록
        await env.DB.batch([
            env.DB.prepare(`
                INSERT INTO snapshots (
                    collected_at,
                    playing,
                    visits,
                    up_votes,
                    down_votes
                ) VALUES (?, ?, ?, ?, ?)
            `).bind(
                timestamp,
                playing,
                visits,
                upVotes,
                downVotes
            ),

            env.DB.prepare(`
                INSERT INTO daily_stats (
                    date,
                    baseline_visits,
                    latest_visits,
                    daily_visits,
                    is_partial,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)

                ON CONFLICT(date) DO UPDATE SET
                    baseline_visits = excluded.baseline_visits,
                    latest_visits = excluded.latest_visits,
                    daily_visits = excluded.daily_visits,
                    is_partial = excluded.is_partial,
                    updated_at = excluded.updated_at
            `).bind(
                date,
                baseline,
                visits,
                dailyVisits,
                isPartial,
                timestamp
            ),

            env.DB.prepare(`
                INSERT INTO collection_runs (
                    collected_at,
                    success,
                    error
                ) VALUES (?, 1, NULL)
            `).bind(timestamp)
        ]);

        console.log("통계 수집 성공", {
            playing,
            visits,
            upVotes,
            downVotes,
            dailyVisits
        });

    } catch (error) {
        console.error("통계 수집 실패:", error);

        await env.DB.prepare(`
            INSERT INTO collection_runs (
                collected_at,
                success,
                error
            ) VALUES (?, 0, ?)
        `).bind(
            timestamp,
            String(error).slice(0, 1000)
        ).run();
    }
}

export default {
    async scheduled(controller, env, ctx) {
        ctx.waitUntil(collect(env));
    }
};
