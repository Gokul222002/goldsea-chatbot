"""add_voice_settings_and_usage_tables

Revision ID: 9b4e1c2f7a01
Revises: 6fc9f6dc8abb
Create Date: 2026-12-22 23:05:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.engine.reflection import Inspector

revision: str = '9b4e1c2f7a01'
down_revision: Union[str, Sequence[str], None] = '6fc9f6dc8abb'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = Inspector.from_engine(bind)
    existing_tables = inspector.get_table_names()

    if 'user_voice_settings' not in existing_tables:
        op.create_table(
            'user_voice_settings',
            sa.Column('user_id', sa.String(length=36), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('voice_id', sa.String(length=50), nullable=False, server_default='Kore'),
            sa.Column('language', sa.String(length=20), nullable=False, server_default='auto'),
            sa.Column('captions_enabled', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index('ix_user_voice_settings_user_id', 'user_voice_settings', ['user_id'], unique=True)

    if 'voice_usage_logs' not in existing_tables:
        op.create_table(
            'voice_usage_logs',
            sa.Column('id', sa.String(length=36), primary_key=True),
            sa.Column('user_id', sa.String(length=36), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
            sa.Column('conversation_id', sa.String(length=36), nullable=True),
            sa.Column('voice_id', sa.String(length=50), nullable=False, server_default='Kore'),
            sa.Column('language', sa.String(length=20), nullable=False, server_default='auto'),
            sa.Column('duration_seconds', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('ended_at', sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index('ix_voice_usage_logs_user_id', 'voice_usage_logs', ['user_id'], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = Inspector.from_engine(bind)
    existing_tables = inspector.get_table_names()

    if 'voice_usage_logs' in existing_tables:
        op.drop_index('ix_voice_usage_logs_user_id', table_name='voice_usage_logs')
        op.drop_table('voice_usage_logs')

    if 'user_voice_settings' in existing_tables:
        op.drop_index('ix_user_voice_settings_user_id', table_name='user_voice_settings')
        op.drop_table('user_voice_settings')
