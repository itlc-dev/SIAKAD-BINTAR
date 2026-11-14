-- CreateTable
CREATE TABLE "idempotency_key" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "id_petugas" UUID NOT NULL,
    "kunci" VARCHAR(64) NOT NULL,
    "hash_body" VARCHAR(64) NOT NULL,
    "status_http" SMALLINT NOT NULL,
    "respons" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_key_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idempotency_key_created_at_idx" ON "idempotency_key"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_key_id_petugas_kunci_key" ON "idempotency_key"("id_petugas", "kunci");
