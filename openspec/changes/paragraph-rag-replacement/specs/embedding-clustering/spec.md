## ADDED Requirements

### Requirement: Generic greedy clustering by embedding similarity
The system SHALL provide a shared utility that groups items into clusters based on pairwise cosine similarity of their embeddings. The function SHALL be generic over the item type `T` and SHALL use `denseCosineSimilarity` from the vector-store module. The algorithm SHALL be greedy: iterate items in order, assign each to the first existing cluster whose representative's embedding exceeds the similarity threshold, or create a new cluster.

#### Scenario: Items above threshold cluster together
- **WHEN** `clusterByEmbedding(items, embeddings, 0.7)` is called
- **WHEN** items A and B have embedding cosine similarity 0.85 (above threshold)
- **THEN** A and B SHALL be in the same cluster
- **THEN** the cluster's representative SHALL be the first item encountered (A)
- **THEN** `members` SHALL contain both A and B

#### Scenario: Items below threshold remain separate
- **WHEN** `clusterByEmbedding(items, embeddings, 0.7)` is called
- **WHEN** items A and B have embedding cosine similarity 0.3 (below threshold)
- **THEN** A and B SHALL be in separate clusters
- **THEN** each cluster SHALL have exactly one member

#### Scenario: Empty input returns empty array
- **WHEN** `clusterByEmbedding([], [], 0.7)` is called
- **THEN** the function SHALL return an empty array `[]`

#### Scenario: Single item returns single cluster
- **WHEN** `clusterByEmbedding([item], [embedding], 0.7)` is called
- **THEN** the function SHALL return one cluster with the item as both representative and sole member

### Requirement: Clusters sorted by member count descending
The returned clusters SHALL be sorted by member count (largest cluster first). This ensures the most common/representative grouping appears first when consumers take top-N clusters.

#### Scenario: Clusters sorted by size
- **WHEN** clustering produces 3 clusters with member counts [2, 5, 1]
- **THEN** the returned array SHALL be ordered [5-member cluster, 2-member cluster, 1-member cluster]

### Requirement: Generic type parameter for multi-domain reuse
The clustering function SHALL accept any item type `T` and return `ClusterResult<T>` containing `representative: T`, `members: T[]`, and `embedding: number[]`. This enables reuse across page-topic-extractor (string paragraphs), feed-assembly (FeedItem topics), and temporal-patterns (BrowsingEvent topics).

#### Scenario: Works with string items
- **WHEN** `clusterByEmbedding<string>(["paragraph A", "paragraph B"], embeddings, 0.7)` is called
- **THEN** each cluster's `representative` and `members` SHALL be of type `string`

#### Scenario: Works with object items
- **WHEN** `clusterByEmbedding<{ id: number; text: string }>(objects, embeddings, 0.7)` is called
- **THEN** each cluster's `representative` and `members` SHALL be of the object type
- **THEN** the function SHALL NOT access or depend on properties of `T`
