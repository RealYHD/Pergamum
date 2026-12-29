CREATE TABLE "annotation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attachment_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"type" text NOT NULL,
	"rects" jsonb NOT NULL,
	"excerpt" text DEFAULT '' NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#facc15' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "annotation" ADD CONSTRAINT "annotation_attachment_id_attachment_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "annotation_attachment_idx" ON "annotation" USING btree ("attachment_id");