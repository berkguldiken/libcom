from django.shortcuts import render

def latest_demo(request):
    return render(request, 'latest_demo.html')
