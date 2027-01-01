package tech.elonext.ai.app;

import tech.elonext.ai.storage.Db;

/** The owner's database, encrypted or not. */
interface LocalDb extends Db { void close(); }
