-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "username" TEXT;
ALTER TABLE "Customer" ADD COLUMN "passwordHash" TEXT;
ALTER TABLE "Customer" ADD COLUMN "recoveryCodesHash" TEXT;

UPDATE "Customer"
SET "username" = split_part("email", '@', 1) || '-' || substr("id", 1, 6)
WHERE "username" IS NULL;

UPDATE "Customer"
SET "passwordHash" = '$2a$12$invalidplaceholderhashinvalidplaceholderhashinv'
WHERE "passwordHash" IS NULL;

ALTER TABLE "Customer" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "passwordHash" SET NOT NULL;
ALTER TABLE "Customer" ALTER COLUMN "email" DROP NOT NULL;

CREATE UNIQUE INDEX "Customer_username_key" ON "Customer"("username");

ALTER TABLE "Video" ADD COLUMN "showRelated" BOOLEAN NOT NULL DEFAULT true;
