DEV ?= 1

serve:
	python run.py

install:
	pip install -r requirements.txt

activate:
	.venv\Scripts\activate

clean:
	rm -rf __pycache__ .pytest_cache
	find . -name "*.pyc" -delete