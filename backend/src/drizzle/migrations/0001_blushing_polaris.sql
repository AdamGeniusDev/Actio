CREATE TYPE "public"."garant_invite_status" AS ENUM('pending', 'accepted', 'declined');--> statement-breakpoint
CREATE TABLE "garant_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"garant_email" text NOT NULL,
	"garant_name" text NOT NULL,
	"token" text DEFAULT gen_random_uuid() NOT NULL,
	"status" "garant_invite_status" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp NOT NULL,
	"responded_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "garant_invites_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "garant_invites" ADD CONSTRAINT "garant_invites_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "garant_invites_user_email_idx" ON "garant_invites" USING btree ("user_id","garant_email");