Data types
A data type defines what kind of data can be stored in a column.
--------------------------------------------------------------------
SERIAL - Auto increment
INT - Integer
BIGINT - Large Integer
VARCHAR - String with limits
TEXT - Unlimited Text
BOOLEAN - TRUE, FALSE
DECIMAL - (precision, scale)
DATE - only date
TIMESTAMP  - date + time
JSONB - {}


constraint
A constraint defines rules for the data.
--------------------------------------------------------------------
PRIMARY KEY
NOT NULL
UNIQUE
DEFAULT
CHECK
FOREIGN KEY


Sql Commands or Keyword
--------------------------------------------------------------------
CREATE - to create table
ALTER - to modify table
SELECT - to read data
INSERT - to store data
UPDATE - to update data
DELETE - to delete data
DROP - to delete table or database

Examples
How to create a table ?
CREATE TABLE products (
	id SERIAL PRIMARY KEY,
	title VARCHAR,
	description TEXT,
	price DECIMAL(10, 2),
	stock INT,
	images TEXT[],
	created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
	updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

How to store data in table ?
INSERT INTO products (title, description, price, stock, images)
VALUES 
(
    'blue shirt',
    'This is my new shirt',
    500.20,
    150,
    ARRAY['https://demo.com', 'https://demo.com', 'https://demo.com']
),
(
    'yellow shirt',
    'This is my new shirt',
    3000.20,
    450,
    ARRAY['https://demo.com', 'https://demo.com', 'https://demo.com']
);

How to read data from table ?
SELECT * FROM products;

How to read seprate column data from table ?
SELECT id, title, price FROM products;

How to read data conditionally ?
SELECT * FROM products WHERE title = 'blue shirt';

How to update a column ?
UPDATE products 
SET price = 5000, title = 'pink shirt'
WHERE id = 1;

How to delete a row ?
DELETE FROM products
WHERE id = 3;

How to delete all data from table ?
DELETE FROM products;

How to sort data ?
SELECT * FROM products
ORDER BY created_at DESC;