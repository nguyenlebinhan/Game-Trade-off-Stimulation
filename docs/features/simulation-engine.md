# Feature 3 — Deterministic simulation engine

## Mục tiêu và phạm vi

Feature 3 cung cấp engine TypeScript thuần, không phụ thuộc React:

```ts
simulateScenario(configuration: ScenarioConfiguration): SimulationResult
```

Input gồm request rate, read ratio, capacity read/write của database, capacity scale-up, số read replica, số shard và phân bố traffic giữa các shard. Output immutable gồm metrics trước/sau, tải theo node, queue/error, events, cost/complexity, giải thích nhanh/kỹ thuật, assumptions và limitations.

Feature này không thay đổi UI. Input controls, animation, run/step/pause và hiển thị metrics thuộc feature tích hợp riêng.

## Quy tắc mô phỏng

### Baseline

`before` luôn mô phỏng một primary, chưa scale-up, chưa replica và chưa shard. Read/write load được tính từ `requestsPerSecond × readRatio` và phần còn lại là writes.

### Scale up

`scaleUpCapacity` được cộng vào read/write capacity của mỗi database node. Cost unit tăng theo tổng capacity bổ sung chia 500.

### Read replica

- Reads được phân theo capacity cấu hình riêng của primary và từng read replica. Tăng số app server chỉ giúp khi app tier là bottleneck.
- Writes chỉ đi vào primary; replica không giải quyết write bottleneck.
- Replication lag là ước lượng áp lực gần saturation: tăng nhanh khi write utilization tiến gần 100%; không phải số đo của một database engine cụ thể.
- Stale-read risk tăng theo lag và read ratio; đây là chỉ báo giáo dục, không phải xác suất production đã hiệu chuẩn.

### App server và async worker

- App server capacity được lấy từ từng mesh. Có load balancer thì capacity cộng dồn; không có thì mô hình giả định traffic dồn vào một instance có capacity lớn nhất.
- Async-write ratio chỉ áp dụng khi có cả queue và worker. Worker throughput bị giới hạn bởi jobs/sec và write capacity DB còn dư; backlog được ước tính trong cửa sổ tải 60 giây và giới hạn bởi queue capacity (jobs).
- Cache hit ratio mặc định 42% khi bật cache, có thể chỉnh 0–100%; cache hit thực tế còn bị giới hạn bởi capacity RPS của cache mesh. Cache hit chỉ giảm read demand tới DB.
- Cửa sổ mô phỏng, DB pending-request buffer và request timeout có thể cấu hình trong Mesh Parameters. DB buffer mặc định 0 tức fail-fast; nếu có buffer, engine ước lượng queue wait trên tổng service capacity và timeout request khi thời gian chờ vượt ngưỡng.

### Sharding

- `even` chia traffic bằng nhau giữa các shard.
- `shardCount` đếm số shard mesh tường minh; 0 shard mesh vẫn mô phỏng một primary không shard. Cost/complexity không âm.
- Mảng distribution phải có đúng `shardCount` phần tử, không âm và tổng bằng 1.
- Một shard là hot shard nếu nhận nhiều hơn 125% phần tải đều lý tưởng.
- Sharding tăng cost và complexity; event nhắc rõ cross-shard query/transaction cần coordination.

### Queue, error và latency

- Node queue/error bằng phần read hoặc write load vượt capacity tương ứng.
- Summary cộng queue/error của tất cả node; served rps bằng request rate trừ error rps.
- Latency dùng xấp xỉ một hàng đợi M/M/1: tăng phi tuyến khi utilization gần 100%, bị giới hạn ở 1.000ms. Mô hình này không đại diện cho p95/p99, connection pool hay nhiều instance chạy song song.
- DB demand vượt capacity được báo thành back pressure; lỗi được ước tính theo buffer và request timeout cấu hình. Queue broker có backlog riêng. Hai loại backlog được ước tính theo cửa sổ tải cấu hình, không phải mô phỏng từng request.

## Interface chính

- `ScenarioConfiguration`: input readonly và được validate.
- `SimulationResult.before` / `after`: snapshot so sánh baseline với kiến trúc được cấu hình.
- `NodeLoad`: read/write load, capacity, utilization, queue và errors theo primary/replica.
- `SimulationEvent`: event có code, severity và message ổn định.
- `quickExplanation` và `technicalExplanation`: giải thích dành cho hai mức độ đọc.

Engine clone input vào result và đóng băng sâu output; không mutate hoặc freeze object input. Cùng input luôn tạo result deep-equal.

## Tiêu chí và kiểm tra

Các case trong `src/game/simulation-engine.test.ts`:

- Low load không tạo queue/error.
- Baseline overload tạo metrics và event chính xác.
- Read-heavy workload hưởng lợi từ replica, đồng thời có lag/stale-read risk.
- Write-heavy workload không được replica giải quyết.
- Even sharding phân tải đều và tăng complexity.
- Hot shard vẫn overload dù aggregate capacity đủ.
- Scale-up cộng đúng capacity/cost.
- Deterministic và immutable.

```bash
npm test
npm run build
```

## Assumptions và limitations

- Requests độc lập; distribution đã đại diện cho routing/key skew.
- Capacity là rps cố định, không tự thay đổi theo thời gian.
- Replica eventual-consistent và chỉ phục vụ reads.
- Network, cache key popularity/eviction, failover, lock contention, transaction coordination, storage growth, retry, timeout và phân bố latency chưa được mô phỏng. Queueing là mô hình tổng hợp theo cửa sổ, không mô phỏng từng request.
- Kết quả dùng cho học trade-off kiến trúc, không dùng làm sizing hoặc benchmark production.

## Trạng thái

Feature 3 hoàn tất ở mức engine và tests/docs. Chưa tích hợp input/metrics/explanations vào game shell.
